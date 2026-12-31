import { Completion } from "../../src/shared/ExecutionContracts.ts";
import { CheckpointStatus } from "../../src/shared/FocusContracts.ts";
import type { RemoteMCPClient } from "./RemoteMCPClient.ts";
import { test, expect, Workday } from "./WorkspaceScenario.ts";
import { DailyPage, PlanningPage, SettingsPage, SpaceSwitcherPage, TimePlanPage } from "./BrowserPages.ts";

test.beforeEach(async ({ scenario }) => {
    await scenario.open();
});

test.describe("Future commitments", () => {
    test.use({ workday: Workday.Upcoming });

    test("Assistant reschedules the next checkpoint without touching the commitment", async ({ page, scenario }) => {
        const { date } = scenario;
        const settings = new SettingsPage(page);
        await scenario.startFocusedWork("Write launch article", "Outline completed");

        const token = await settings.issueAssistantToken("Checkpoint assistant", "企業", ["調整下一次檢查時刻"]);
        const scheduler = await scenario.connectAssistant(token);
        const tools = await scheduler.tools();
        expect(tools, "Explicit permission enables checkpoint scheduling").toContain("compass_schedule_checkpoint");
        expect(tools, "Checkpoint permission does not grant time plan writes").not.toContain("compass_update_time_plan");

        const original = await scheduler.call("compass_daily_focus", { date });
        const firstAt = new Date(Date.now() + 3600000).toISOString();
        const nextAt = new Date(Date.now() + 1800000).toISOString();
        const request = { date, focusId: original.focus.id, expectedCheckpointId: null, dueAt: firstAt, reason: "Review the completed outline" };
        const first = await scheduler.call("compass_schedule_checkpoint", request);
        const replacement = { ...request, expectedCheckpointId: first.id, dueAt: nextAt, reason: "Shorter follow-up after progress review" };
        const next = await scheduler.call("compass_schedule_checkpoint", replacement);
        await scheduler.expectRejected("compass_schedule_checkpoint", { ...replacement, reason: "Stale assistant decision" }, "Compass API returned HTTP 409");

        const latest = await scheduler.call("compass_daily_focus", { date });
        expect(latest.focus, "Checkpoint changes must not rewrite the owner's commitment").toEqual({ ...original.focus, checkpointAt: nextAt });
        expect(latest.checkIns, "Assistant must not fabricate check-ins").toEqual(original.checkIns);

        const history = await scheduler.call("compass_checkpoints", { from: date, to: date });
        expect(history.find((item: { id: number }) => item.id === first.id).status, "Previous checkpoint remains cancelled in history").toBe(CheckpointStatus.Cancelled);
        expect(history.find((item: { id: number }) => item.id === next.id), "New checkpoint records the source and reason").toMatchObject({ dueAt: nextAt, status: CheckpointStatus.Pending, replacesCheckpointId: first.id, reason: replacement.reason, assistantTokenName: "Checkpoint assistant" });

        const focusPath = "daily-focus/" + date;
        expect(await scenario.requestAsAssistant(token, "PUT", scenario.businessPath(focusPath), { ...original.focus, outcome: "Unauthorized replacement" }), "Scheduling permission cannot replace the focus even with a same-origin request").toBe(401);
        expect(await scenario.requestAsAssistant(token, "PUT", "spaces/" + scenario.personalId + "/" + focusPath + "/checkpoint", { ...replacement, expectedCheckpointId: next.id }), "Scheduling permission is space-scoped").toBe(401);

        await page.getByRole("button", { name: "今日", exact: true }).click();
        await expect(page.locator("#focus-next-checkpoint"), "Owner sees the assistant's new checkpoint").not.toHaveText("未安排");
        await page.getByText("檢查點紀錄", { exact: false }).click();
        await expect(page.getByText(replacement.reason, { exact: false })).toBeVisible();
    });
});

test("Assistant arranges the day and respects the owner's later adjustments", async ({ page, scenario }) => {
    const { date } = scenario;
    const timePlan = new TimePlanPage(page);
    const goal = await scenario.startFocusedWork("Write feature article", "Outline completed");
    const action = await scenario.addCompassAction("Prepare client agenda");

    const token = await new SettingsPage(page).issueAssistantToken("Planning assistant", "企業", ["安排每日 P 時間表"]);
    const planner = await scenario.connectAssistant(token);
    const executionRecords = await planner.call("compass_execution_records", { from: date, to: date });
    const original = await planner.call("compass_time_blocks", { date });
    const upserts = [
        { title: "Article draft", startMinute: 540, durationMinutes: 120, objectiveId: goal.id, executionId: null },
        { title: "Client meeting", startMinute: 660, durationMinutes: 60, objectiveId: null, executionId: null },
        { title: action.title, startMinute: 780, durationMinutes: 30, objectiveId: null, executionId: action.id },
        { title: "Quick follow-up", startMinute: 810, durationMinutes: 15, objectiveId: null, executionId: null },
    ];
    const planned = await planner.call("compass_update_time_plan", { date, expectedBlocks: original, upserts, removeIds: [] });
    expect(planned, "Assistant saves linked work and adjacent short appointments together").toHaveLength(4);

    await page.getByRole("button", { name: "今日", exact: true }).click();
    await timePlan.verifyBlock("11:00 至 12:00 Client meeting");
    await timePlan.verifyShortBlocks(["13:00 至 13:30 Prepare client agenda", "13:30 至 13:45 Quick follow-up"]);
    await timePlan.dragBlock("13:30 至 13:45 Quick follow-up", 12, "12:30 至 12:45 Quick follow-up");
    await timePlan.moveBlock("13:00 至 13:30 Prepare client agenda", 840, "14:00 至 14:30 Prepare client agenda");

    await planner.expectRejected("compass_update_time_plan", { date, expectedBlocks: planned, upserts: [upserts[0]], removeIds: [] }, "Compass API returned HTTP 409");
    const edited = await planner.call("compass_time_blocks", { date });
    expect(edited.find((block: { executionId: number }) => block.executionId === action.id), "Owner's adjustment persists and stale write did not overwrite it").toMatchObject({ startMinute: 840, durationMinutes: 30 });
    expect(edited.find((block: { title: string }) => block.title === "Quick follow-up"), "Dragging into a compressed hour persists the intended time").toMatchObject({ startMinute: 750, durationMinutes: 15 });

    const article = edited.find((block: { title: string }) => block.title === "Article draft");
    const moved = { ...upserts[0], id: article.id, startMinute: 480 };
    await planner.expectRejected("compass_update_time_plan", { date, expectedBlocks: edited, upserts: [moved, { ...upserts[2], executionId: 99999999 }], removeIds: [] }, "Compass API returned HTTP 404");
    expect(await planner.call("compass_time_blocks", { date }), "An invalid action rolls back the entire batch").toEqual(edited);

    const revised = await planner.call("compass_update_time_plan", { date, expectedBlocks: edited, upserts: [moved], removeIds: [] });
    expect(revised.find((block: { id: number }) => block.id === article.id), "Rescheduling preserves the time block ID").toMatchObject({ startMinute: 480 });
    expect(revised.find((block: { title: string }) => block.title === "Client meeting"), "Omitted meetings remain unchanged").toEqual(edited.find((block: { title: string }) => block.title === "Client meeting"));
    expect(await planner.call("compass_execution_records", { from: date, to: date }), "Planning does not modify actual work records").toEqual(executionRecords);

    expect(await scenario.requestAsAssistant(token, "PUT", "spaces/" + scenario.personalId + "/time-blocks/" + date, { expectedBlocks: [], upserts, removeIds: [] }), "Time plan permission is space-scoped").toBe(401);
});

test("Assistant schedules across spaces without seeing private appointments", async ({ page, scenario }) => {
    const { date, personalId, businessId } = scenario;
    const appointments = [
        { spaceId: personalId, title: "Personal reading", startMinute: 600 },
        { spaceId: businessId, title: "Business meeting", startMinute: 570 },
        { spaceId: null, title: "Lunch", startMinute: 720 },
    ];
    for (const appointment of appointments) {
        await scenario.write("POST", "personal/time-blocks/" + date, { ...appointment, durationMinutes: 30, objectiveId: null, executionId: null });
    }
    const day = await scenario.read("personal/daily-entries/" + date);
    const shared = { weather: "晴朗", mood: "好", water: 3, exercise: true, wishReview: true };
    await scenario.write("PUT", "personal/daily-entries/" + date, { expectedRevision: day.revision, value: { ...day.value, ...shared }, resolveMigration: false });

    const goal = await scenario.publishDailyGoal("Plan customer interviews");

    const settings = new SettingsPage(page);
    const token = await settings.issueMultiSpaceToken("Unified scheduling assistant", [
        { space: "企業", permissions: ["正式規劃與目標", "每日核心安排、檢查點及恢復點", "安排每日 P 時間表"] },
        { space: "個人", permissions: ["正式規劃與目標"] },
    ], ["讀取統一時間表", "安排統一時間表", "天氣、心情與健康狀態"]);
    const assistant = await scenario.connectAssistant(token);

    expect(await assistant.tools()).not.toContain("compass_personal_daily_focus");
    expect((await assistant.call("compass_spaces")).map((space: { id: number }) => space.id).sort()).toEqual([personalId, businessId].sort());

    const readGoalIds = async (spaceId: number) => (await assistant.call("compass_objectives", { spaceId })).goals.map((item: { id: number }) => item.id);
    expect(await readGoalIds(businessId)).toContain(goal.id);
    expect(await readGoalIds(personalId), "Goals stay in their own space").not.toContain(goal.id);
    await assistant.expectRejected("compass_objectives", {}, "Compass API request failed");

    const current = await assistant.call("compass_personal_time_plan", { date });
    expect(current.blocks.map((block: { title: string }) => block.title)).toEqual(["Business meeting", "Lunch"]);
    expect(current.busy).toEqual([{ startMinute: 600, durationMinutes: 30 }]);
    expect(JSON.stringify(current)).not.toContain("Personal reading");

    const status = await assistant.call("compass_personal_daily_summary", { date });
    expect(status.value).toEqual(shared);
    expect(status).not.toHaveProperty("sources");

    const ownerBlocks = await scenario.read("personal/time-blocks/" + date);
    const privateBlock = ownerBlocks.find((block: { title: string }) => block.title === "Personal reading");
    const { date: _blockDate, ...meeting } = current.blocks.find((block: { title: string }) => block.title === "Business meeting");
    const upsert = { ...meeting, startMinute: 630 };

    await assistant.expectRejected("compass_update_personal_time_plan", { date, expected: current, upserts: [upsert], removeIds: [privateBlock.id] }, "Compass API returned HTTP 403");
    expect(await assistant.call("compass_personal_time_plan", { date })).toEqual(current);

    const buffer = { spaceId: null, title: "Buffer", startMinute: 780, durationMinutes: 30, objectiveId: null, executionId: null };
    const updated = await assistant.call("compass_update_personal_time_plan", { date, expected: current, upserts: [upsert, buffer], removeIds: [] });
    expect(updated.blocks.find((block: { id: number }) => block.id === meeting.id).startMinute).toBe(630);
    expect(updated.busy).toEqual(current.busy);
    await assistant.expectRejected("compass_update_personal_time_plan", { date, expected: current, upserts: [], removeIds: [] }, "Compass API returned HTTP 409");
    expect((await scenario.read("personal/time-blocks/" + date)).find((block: { id: number }) => block.id === privateBlock.id)).toEqual(privateBlock);

    expect(await scenario.requestAsAssistant(token, "GET", "personal/daily-entries/" + date), "Shared status grant cannot access full journal or migration sources").toBe(401);
    await settings.revokeAssistantToken("Unified scheduling assistant");
    expect(await scenario.requestAsAssistant(token, "GET", "personal/time-plan/" + date), "Revoked personal access is rejected").toBe(401);
});

test("Assistant refines a published goal, adds a missing label and yields to the owner's draft", async ({ page, scenario }) => {
    const { date } = scenario;
    const planning = new PlanningPage(page);
    const goal = await scenario.publishDailyGoal("Review product feedback");
    const token = await new SettingsPage(page).issueAssistantToken("Objective editor", "企業", ["修改既有正式目標", "新增目標標籤"]);
    const editor = await scenario.connectAssistant(token);

    const plan = await editor.call("compass_objectives");
    const published = plan.goals.find((item: { id: number }) => item.id === goal.id);
    const changes = { title: "Review customer feedback", description: "https://example.test/card/123" };
    const updated = await editor.call("compass_update_objective", { objectiveId: goal.id, expectedRevision: plan.revision, changes });
    expect(updated.goals.find((item: { id: number }) => item.id === goal.id), "The same objective receives only the requested changes").toEqual({ ...published, ...changes });
    expect(updated.goals.filter((item: { id: number }) => item.id !== goal.id), "Other objectives remain unchanged").toEqual(plan.goals.filter((item: { id: number }) => item.id !== goal.id));

    await editor.expectRejected("compass_update_objective", { objectiveId: goal.id, expectedRevision: plan.revision, changes }, "Compass API returned HTTP 409");
    await editor.expectRejected("compass_update_objective", { objectiveId: goal.id, expectedRevision: updated.revision, changes: { customFields: [] } }, "Compass API returned HTTP 403");
    expect(await editor.call("compass_objectives"), "The successful edit persists and rejected edits do not change it").toEqual(updated);

    const priorVersion = plan.versions.find((item: { setKey: string }) => item.setKey === "day:" + date.slice(0, 7));
    const historical = await editor.call("compass_plan_version", { versionId: priorVersion.id });
    expect(historical.goals.find((item: { id: number }) => item.id === goal.id), "Previous publication remains immutable").toEqual(published);

    const label = await editor.call("compass_create_label", { name: "Customer research", color: "#336699" });
    const labeled = await editor.call("compass_objectives");
    expect(labeled.labels, "The new label joins the space's existing labels").toEqual([...updated.labels, label]);
    await editor.call("compass_update_objective", { objectiveId: goal.id, expectedRevision: labeled.revision, changes: { labelIds: [label.id] } });

    expect(await scenario.requestAsAssistant(token, "POST", "spaces/" + scenario.personalId + "/labels", { name: "Wrong space", color: "#336699" }), "Label permission is space-scoped").toBe(401);

    await page.getByRole("button", { name: "今日", exact: true }).click();
    await new SpaceSwitcherPage(page).select("企業");
    await planning.open();
    await planning.verifyDailyGoalLabel(changes.title, "Customer research");

    const ownerDescription = changes.description + "\nOwner's draft note";
    await planning.editDailyDescription(changes.title, ownerDescription);

    const withDraft = await editor.call("compass_objectives");
    expect(withDraft.hasDraft, "Assistant can detect an active owner draft").toBe(true);
    await editor.expectRejected("compass_update_objective", { objectiveId: goal.id, expectedRevision: withDraft.revision, changes: { description: "Conflicting edit" } }, "Compass API returned HTTP 409");
    await planning.publish();

    const ownerPublished = await editor.call("compass_objectives");
    expect(ownerPublished.goals.find((item: { id: number }) => item.id === goal.id).description, "Owner draft survives the assistant conflict and publishes").toBe(ownerDescription);
});

test("Assistant records actual work for the owner to review", async ({ page, scenario }) => {
    const { date, personalId, businessId } = scenario;
    const goal = await scenario.startFocusedWork("Summarize client meeting", "Notes collected");
    const [label] = (await scenario.read(scenario.businessPath("objectives"))).labels;
    const ownerRecords = await scenario.readBusinessRecords();
    const directAction = ownerRecords.find((record: { directObjectiveId?: number }) => record.directObjectiveId === goal.id);
    const checkIn = ownerRecords.find((record: { isCheckIn: boolean }) => record.isCheckIn);

    const settings = new SettingsPage(page);
    const token = await settings.issueMultiSpaceToken("Execution assistant", [
        { space: "企業", permissions: ["正式規劃與目標", "執行記錄、指標及達成情況", "新增及修改執行記錄"] },
        { space: "個人", permissions: ["執行記錄、指標及達成情況"] },
    ], [], true);
    const writer = await scenario.connectAssistant(token);
    const ensure = { objectiveId: goal.id, date };
    expect((await writer.call("compass_ensure_daily_goal_action", { ...ensure, spaceId: businessId })).id, "The day's existing action is reused").toBe(directAction.id);
    await writer.expectRejected("compass_ensure_daily_goal_action", { ...ensure, spaceId: personalId }, "Compass API returned HTTP 401");

    const input = { date, title: "Assistant meeting summary", content: "Draft notes", completion: null, effortMinutes: 20, objectiveIds: [goal.id], labelIds: [label.id], measurements: [], compassItemIds: [] };
    const record = await writer.call("compass_create_execution_record", { ...input, spaceId: businessId });
    expect(record.labelIds, "Assistant labels the work it records").toEqual([label.id]);
    const changes = { content: "Confirmed meeting notes", completion: 2, effortMinutes: 25 };
    const update = { spaceId: businessId, executionId: record.id, expected: record, changes };
    expect(await writer.call("compass_update_execution_record", update)).toEqual({ ...record, ...changes });
    await writer.expectRejected("compass_update_execution_record", { ...update, changes: { content: "Stale notes" } }, "Compass API returned HTTP 409");
    await writer.expectRejected("compass_update_execution_record", { ...update, executionId: checkIn.id }, "Compass API returned HTTP 404");
    await writer.expectRejected("compass_create_execution_record", { ...input, labelIds: [99999999], spaceId: businessId }, "Compass API returned HTTP 404");
    await writer.expectRejected("compass_create_execution_record", { ...input, spaceId: personalId }, "Compass API returned HTTP 401");
    expect(await scenario.requestAsAssistant(token, "DELETE", scenario.businessPath("execution-records/" + record.id)), "Assistants cannot delete records").toBe(401);

    await page.getByRole("button", { name: "今日", exact: true }).click();
    const card = page.locator(".space-execution-list .goal-card").filter({ hasText: record.title });
    await expect(card.getByText(changes.content, { exact: true })).toBeVisible();
    await card.getByRole("button", { name: "工作狀態與記錄" }).click();
    await expect(page.getByRole("dialog").getByLabel("執行結果／備註")).toHaveValue(changes.content);
    await page.getByRole("dialog").getByRole("button", { name: "取消", exact: true }).click();

    await settings.open("外部助理");
    await settings.revokeAssistantToken("Execution assistant");
    expect(await scenario.requestAsAssistant(token, "POST", scenario.businessPath("execution-records"), input), "Revoked credentials cannot write").toBe(401);
});

test("Assistant sorts the owner's compass actions by role", async ({ page, scenario }) => {
    const specialist = await scenario.write("POST", scenario.businessPath("labels"), { name: "Specialist work", color: "#176b68" });
    const manager = await scenario.write("POST", scenario.businessPath("labels"), { name: "Manager work", color: "#705699" });
    await scenario.addCompassAction("Publish the product post");
    await scenario.addCompassAction("Weekly meeting with Tim");

    const token = await new SettingsPage(page).issueMultiSpaceToken("Role assistant", [
        { space: "企業", permissions: ["正式規劃與目標", "執行記錄、指標及達成情況", "新增及修改執行記錄"] },
    ], [], true);
    const assistant = await scenario.connectAssistant(token);
    const { labels } = await assistant.call("compass_objectives");
    expect(labels, "The assistant finds the owner's labels").toEqual(expect.arrayContaining([expect.objectContaining({ id: specialist.id }), expect.objectContaining({ id: manager.id })]));

    const records = await assistant.call("compass_execution_records", { from: scenario.date, to: scenario.date });
    const roles = new Map([["Publish the product post", specialist], ["Weekly meeting with Tim", manager]]);
    for (const record of records) {
        const labelIds = [roles.get(record.title)!.id];
        const updated = await assistant.call("compass_update_execution_record", { executionId: record.id, expected: record, changes: { labelIds } });
        expect(updated, "Only the labels change").toEqual({ ...record, labelIds });
    }
    expect(records, "Both actions were sorted").toHaveLength(2);

    await page.goto("/");
    await new SpaceSwitcherPage(page).select("企業");
    const daily = new DailyPage(page);
    await daily.verifyActionLabel("Publish the product post", "Specialist work");
    await daily.verifyActionLabel("Weekly meeting with Tim", "Manager work");
});

test.describe("Owner and assistant work on the same task", () => {
    const title = "Prepare the client proposal";
    const assistantNote = "Assistant: the client prefers Friday";
    let assistant: RemoteMCPClient;
    let label: { id: number; name: string };

    test.beforeEach(async ({ page, scenario }, testInfo) => {
        label = await scenario.write("POST", scenario.businessPath("labels"), { name: "Shared task " + testInfo.line, color: "#176b68" });
        await scenario.addCompassAction(title);
        const token = await new SettingsPage(page).issueMultiSpaceToken("Task assistant " + testInfo.line, [
            { space: "企業", permissions: ["執行記錄、指標及達成情況", "新增及修改執行記錄"] },
        ], [], true);
        assistant = await scenario.connectAssistant(token);

        await page.goto("/");
        await new SpaceSwitcherPage(page).select("企業");
    });

    async function updateAsAssistant(date: string, changes: object) {
        const [record] = await assistant.call("compass_execution_records", { from: date, to: date });
        await assistant.call("compass_update_execution_record", { executionId: record.id, expected: record, changes });
    }

    test("Ticking a task keeps the note and label the assistant just added", async ({ page, scenario }) => {
        await updateAsAssistant(scenario.date, { content: assistantNote, labelIds: [label.id] });
        await new DailyPage(page).tickAction(title);

        const [saved] = await scenario.readBusinessRecords();
        expect(saved).toMatchObject({ completion: Completion.Done, content: assistantNote, labelIds: [label.id] });
    });

    test("Saving the task dialog keeps the assistant's update to other fields", async ({ page, scenario }) => {
        const dialog = await new DailyPage(page).openAction(title);
        await dialog.locator("#action-work-next").fill("Draft the first page");
        await updateAsAssistant(scenario.date, { content: assistantNote, labelIds: [label.id] });
        await dialog.getByRole("button", { name: "儲存", exact: true }).click();
        await expect(dialog, "Separate changes need no decision").toHaveCount(0);

        const [saved] = await scenario.readBusinessRecords();
        expect(saved).toMatchObject({ content: assistantNote, labelIds: [label.id], work: { nextAction: "Draft the first page" } });
    });

    test("Two notes for one task are both kept for the owner to tidy", async ({ page, scenario }) => {
        const dialog = await new DailyPage(page).openAction(title);
        const note = dialog.getByRole("textbox", { name: "備註（選填）", exact: true });
        await note.fill("Owner: start with the budget");
        await updateAsAssistant(scenario.date, { content: assistantNote });
        await dialog.getByRole("button", { name: "儲存", exact: true }).click();

        await expect(dialog.getByText(/兩份文字都已保留/)).toBeVisible();
        await expect(note).toHaveValue(new RegExp(assistantNote + "[\\s\\S]*Owner: start with the budget"));

        await note.fill("Budget first, deliver on Friday");
        await dialog.getByRole("button", { name: "儲存", exact: true }).click();
        await expect(dialog).toHaveCount(0);
        const [saved] = await scenario.readBusinessRecords();
        expect(saved.content).toBe("Budget first, deliver on Friday");
    });

    test("Editing results keeps the assistant's note and label", async ({ page, scenario }) => {
        await (await new DailyPage(page).openAction(title)).getByRole("button", { name: /執行結果與數值/ }).click();
        const editor = page.getByRole("dialog", { name: "執行記錄", exact: true });
        await editor.getByLabel("人類實際投入（分鐘，選填）").fill("45");
        await updateAsAssistant(scenario.date, { content: assistantNote, labelIds: [label.id] });
        await editor.getByRole("button", { name: "儲存執行記錄", exact: true }).click();
        await expect(editor).toHaveCount(0);

        const [saved] = await scenario.readBusinessRecords();
        expect(saved).toMatchObject({ effortMinutes: 45, content: assistantNote, labelIds: [label.id] });
    });
});
