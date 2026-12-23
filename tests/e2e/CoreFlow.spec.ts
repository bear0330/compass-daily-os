import { PlanningCalendar } from "../../src/domain/PlanningCalendar.ts";
import { ContinuationKind } from "../../src/shared/ActionContracts.ts";
import { CheckpointStatus } from "../../src/shared/FocusContracts.ts";
import { test, expect } from "@playwright/test";
import { DailyPage, LoginPage, PlanningPage, FocusPage, SettingsPage, TimePlanPage, SpaceSwitcherPage, ReviewPage } from "./BrowserPages.ts";
import { RemoteMCPClient } from "./RemoteMCPClient.ts";

test("Owner publishes an outcome, records progress and grants and revokes remote assistant access", async ({ page, request, baseURL }) => {
    expect((await request.get("/api/v1/spaces")).status(), "Private API must reject unauthenticated requests").toBe(401);

    const login = new LoginPage(page);
    const daily = new DailyPage(page);
    const planning = new PlanningPage(page);
    const focus = new FocusPage(page);
    const switcher = new SpaceSwitcherPage(page);

    await login.initializeOwner("owner@example.test", "local-test-password-123", "local-test-initialization-token");
    await expect(page.locator(".compass-cell")).toHaveCount(9);
    await daily.verifyAutomaticReflection();
    await daily.verifyConcurrentDailyChange(baseURL!);
    await daily.verifyCompassAppearance();
    await daily.verifyWorkdayNavigation();
    await expect(page.locator("#journal")).toHaveValue("");

    await page.getByText("此空間的目標與筆記", { exact: true }).click();
    await page.locator("#space-journal").fill("Personal-only note");
    await daily.record("Personal reflection", "Completed the morning reflection");
    const date = await page.locator("#entry-date").inputValue();
    const spaces = await (await page.request.get("/api/v1/spaces")).json();
    const personalId = spaces.find((space: { name: string }) => space.name === "個人").id;
    const businessId = spaces.find((space: { name: string }) => space.name === "企業").id;
    await switcher.verifyAllVisible(["個人", "企業"]);
    await page.locator("#journal").fill("Unsaved shared reflection");
    await switcher.select("企業");
    await expect(page.locator("#journal")).toHaveValue("Unsaved shared reflection");
    await expect(page.locator("#space-journal")).toHaveValue("");
    await page.locator("#space-journal").fill("Business-only note");
    await daily.record("Personal reflection", "Completed the morning reflection");

    const initialCompass = (await (await page.request.get("/api/v1/spaces/" + businessId + "/compasses")).json())[0];
    const initialPlan = await (await page.request.get("/api/v1/spaces/" + businessId + "/planning-draft")).json();
    expect(initialCompass.items.map((item: { label: string }) => item.label), "Enterprise compass keeps the configured order").toEqual(["網站及系統", "集客及行銷", "資金及策略", "經營品牌", "企業核心問題", "情緒習慣、思考習慣、行為習慣", "內容及商品", "使命及願景", "團隊及社群"]);
    expect(initialCompass.items.map((item: { dimensionId: number }) => item.dimensionId).sort(), "Compass uses the same nine dimension IDs as planning").toEqual(initialPlan.dimensions.map((item: { id: number }) => item.id).sort());

    await planning.open();
    await planning.createGoal("Publish service introduction");
    await expect(page.getByText("草稿已儲存", { exact: true })).toBeVisible();
    await page.reload();
    await switcher.select("企業");
    await planning.open();
    await expect(page.locator(".goal-card").filter({ hasText: "Publish service introduction" }), "Automatically saved draft survives reload").toBeVisible();

    const before = await page.request.get("/api/v1/spaces/" + businessId + "/objectives");
    expect((await before.json()).goals).toHaveLength(0);

    const savedDraft = await (await page.request.get("/api/v1/spaces/" + businessId + "/planning-draft")).json();
    expect(savedDraft.goals[0].customFields[0].definition.name, "Optional assessment is persisted in the draft").toBe("工作必要性評估");
    expect(savedDraft.goals[0].customFields[0].values, "Assessment answers are optional").toEqual([]);

    await planning.publish();
    await planning.verifyEditorDialog("Publish service introduction");
    await planning.returnToday();
    await daily.verifySearchableCompassReference("Publish service introduction");
    await planning.open();
    await planning.verifyGoalExecutionHistory("Publish service introduction");
    await planning.returnToday();
    await daily.verifySearchableGoalPicker("Publish service introduction");

    await focus.commit("Complete an article draft");
    await daily.verifySectionOrder();
    await focus.recordProgress("Outline completed");
    await daily.record("Business reflection", "Draft started");
    const actionNote = "Ask about the project timeline";
    await daily.addAction("Prepare meeting notes", actionNote, "Operational");
    await daily.verifyActionLabel("Prepare meeting notes", "Operational");
    await daily.verifyCompactExecution("Prepare meeting notes", actionNote);
    await daily.relabelAction("Prepare meeting notes", "Operational", "Strategy");
    await daily.verifySearchableExistingRecord("Prepare meeting notes");

    const compassSettings = new SettingsPage(page);
    await compassSettings.replaceCompassDimension(1, "Service validation");
    await expect(page.locator(".compass-cell").first().getByText("Service validation", { exact: true })).toBeVisible();
    await expect(page.getByText("其他面向 · 網站及系統", { exact: true }), "Unselected dimensions retain daily history").toBeVisible();
    await compassSettings.replaceCompassDimension(1, "網站及系統");
    await expect(page.locator(".compass-cell").first().getByText("Prepare meeting notes", { exact: true }), "Reselecting a dimension restores its original action references").toBeVisible();

    const current = await page.request.get("/api/v1/spaces/" + businessId + "/daily-focus/" + date);
    expect(current.ok()).toBe(true);
    const data = await current.json();
    expect(data.focus.budgetMinutes).toBe(180);
    const coreRecords = await (await page.request.get("/api/v1/spaces/" + businessId + "/execution-records?from=" + date + "&to=" + date)).json();
    expect(coreRecords.filter((record: { directObjectiveId?: number }) => record.directObjectiveId === data.focus.objectiveId), "Core selection also creates exactly one direct action").toHaveLength(1);
    expect(data.checkIns[0].outcome, "Check-in outcome persists").toBe("Outline completed");

    const labels: { id: number; name: string }[] = (await (await page.request.get("/api/v1/spaces/" + businessId + "/objectives")).json()).labels;
    const strategy = labels.find(label => label.name === "Strategy")!;
    const action = coreRecords.find((record: { title: string }) => record.title === "Prepare meeting notes");
    expect(action, "Note edits, completion and relabeling keep one action with its latest label").toMatchObject({ labelIds: [strategy.id] });

    const nextDate = PlanningCalendar.addDays(date, 1);
    const continued = await page.request.post("/api/v1/spaces/" + businessId + "/action-continuations", { headers: { Origin: baseURL! }, data: { date: nextDate, sourceDate: date, choices: [{ kind: ContinuationKind.Action, sourceId: action.id }] } });
    expect((await continued.json())[0], "An unfinished action keeps its label on the next day").toMatchObject({ date: nextDate, title: "Prepare meeting notes", labelIds: [strategy.id] });

    const events = await page.request.get("/api/v1/spaces/" + businessId + "/execution-records?from=" + date + "&to=" + date);
    expect(events.ok(), "Shared execution API is readable after check-in").toBe(true);
    const records = await events.json();
    expect(records.filter((record: { id: number }) => record.id === data.checkIns[0].executionId), "Check-in creates exactly one shared execution event").toHaveLength(1);

    const personal = await page.request.get("/api/v1/spaces/" + personalId + "/daily-entries/" + date);
    expect((await personal.json()).journal).toBe("Personal-only note");
    expect((await (await page.request.get("/api/v1/spaces/" + businessId + "/daily-entries/" + date)).json()).journal).toBe("Business-only note");

    const settings = new SettingsPage(page);
    await settings.open("外部助理");
    await settings.verifyPermissionSelection();
    const token = await settings.issueAssistantToken("Scenario assistant", "企業");
    const endpoint = new URL("/mcp", baseURL);
    const sharedDate = "2027-01-04";
    await daily.verifyPersonalDaily(sharedDate, endpoint.origin);
    await daily.verifyRetiredDailyWrite(sharedDate, endpoint.origin, businessId);
    await daily.verifyPersonalTimePlan(sharedDate, endpoint.origin, personalId, businessId);
    expect((await request.get("/api/v1/personal/daily-entries/" + sharedDate)).status(), "Anonymous clients cannot read personal daily data").toBe(401);
    for (const resource of ["daily-entries", "time-blocks", "daily-comparison"]) {
        expect((await request.get("/api/v1/personal/" + resource + "/" + sharedDate, { headers: { Authorization: "Bearer " + token } })).status(), "Legacy single-space tokens cannot read personal resources").toBe(401);
    }
    const init = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "anonymous", version: "1" } } };
    const headers = { Accept: "application/json, text/event-stream" };
    expect((await request.post(endpoint.href, { headers, data: init })).status(), "MCP must reject anonymous initialization").toBe(401);

    expect((await request.post(endpoint.href, { headers: { ...headers, Authorization: "Bearer compass_" + "0".repeat(64) }, data: init })).status(), "Invalid MCP credentials must be rejected").toBe(401);

    const internal = await request.get("/internal/assistant-identity", { headers: { Authorization: "Bearer " + token } });
    expect(internal.headers()["content-type"] ?? "", "Internal identity endpoint must not expose JSON through public Worker").not.toContain("application/json");

    const assistant = new RemoteMCPClient(endpoint, token);
    try {
        await assistant.connect();
        const tools = await assistant.tools();
        expect(tools, "Planning and execution tools should be discoverable").toContain("compass_daily_focus");
        expect(tools, "Unapproved journal tools must not be exposed").not.toContain("compass_daily_entry");
        expect(tools, "Read-only token must not expose execution writes").not.toContain("compass_create_execution_record");
        expect(tools).not.toContain("compass_update_execution_record");
        expect(tools, "Read-only token must not expose checkpoint writes").not.toContain("compass_schedule_checkpoint");
        expect(tools, "Read-only token must not expose time plan writes").not.toContain("compass_update_time_plan");
        expect(tools, "Read-only token must not expose label creation").not.toContain("compass_create_label");

        expect((await assistant.call("compass_objectives")).goals.map((goal: { title: string }) => goal.title), "Remote assistant sees published business goals").toContain("Publish service introduction");
        const remoteFocus = await assistant.call("compass_daily_focus", { date });
        expect(remoteFocus.checkIns[0].outcome, "MCP reads the persisted browser check-in").toBe("Outline completed");

        const unauthorized = await request.get("/api/v1/spaces/" + personalId + "/objectives", { headers: { Authorization: "Bearer " + token } });
        expect(unauthorized.status(), "Assistant cannot read another space").toBe(401);

        const denied = await request.put("/api/v1/spaces/" + businessId + "/daily-focus/" + date + "/checkpoint", {
            headers: { Authorization: "Bearer " + token },
            data: { focusId: remoteFocus.focus.id, expectedCheckpointId: null, dueAt: new Date(Date.now() + 3600000).toISOString(), reason: "Follow up" },
        });
        expect(denied.status(), "Read-only credentials must not schedule checkpoints through HTTP").toBe(401);

        await settings.revokeAssistantToken("Scenario assistant");
        const revoked = await request.post(endpoint.href, { headers: { ...headers, Authorization: "Bearer " + token }, data: init });
        expect(revoked.status(), "Revocation prevents further MCP requests").toBe(401);
    } finally {
        await assistant.close();
    }

    const schedulingToken = await settings.issueAssistantToken("Checkpoint assistant", "企業", ["調整下一次檢查時刻"]);
    const scheduler = new RemoteMCPClient(endpoint, schedulingToken);
    try {
        await scheduler.connect();
        const tools = await scheduler.tools();
        expect(tools, "Explicit permission enables checkpoint scheduling").toContain("compass_schedule_checkpoint");
        expect(tools, "Checkpoint permission does not grant time plan writes").not.toContain("compass_update_time_plan");

        const original = await scheduler.call("compass_daily_focus", { date });
        const firstAt = new Date(Date.now() + 3600000).toISOString();
        const first = await scheduler.call("compass_schedule_checkpoint", { date, focusId: original.focus.id, expectedCheckpointId: null, dueAt: firstAt, reason: "Review the completed outline" });

        const nextAt = new Date(Date.now() + 1800000).toISOString();
        const next = await scheduler.call("compass_schedule_checkpoint", { date, focusId: original.focus.id, expectedCheckpointId: first.id, dueAt: nextAt, reason: "Shorter follow-up after progress review" });

        await scheduler.expectRejected("compass_schedule_checkpoint", { date, focusId: original.focus.id, expectedCheckpointId: first.id, dueAt: firstAt, reason: "Stale assistant decision" }, "Compass API returned HTTP 409");

        const latest = await scheduler.call("compass_daily_focus", { date });
        expect(latest.focus, "Checkpoint changes must not rewrite the owner's commitment").toEqual({ ...original.focus, checkpointAt: nextAt });
        expect(latest.checkIns, "Assistant must not fabricate check-ins").toEqual(original.checkIns);

        const history = await scheduler.call("compass_checkpoints", { from: date, to: date });
        expect(history.find((item: { id: number }) => item.id === first.id).status, "Previous checkpoint remains cancelled in history").toBe(CheckpointStatus.Cancelled);
        expect(history.find((item: { id: number }) => item.id === next.id), "New checkpoint records the source and reason").toMatchObject({ dueAt: nextAt, status: CheckpointStatus.Pending, replacesCheckpointId: first.id, reason: "Shorter follow-up after progress review", assistantTokenName: "Checkpoint assistant" });

        const forbidden = await request.put("/api/v1/spaces/" + businessId + "/daily-focus/" + date, { headers: { Authorization: "Bearer " + schedulingToken, Origin: endpoint.origin }, data: { ...original.focus, outcome: "Unauthorized replacement" } });
        expect(forbidden.status(), "Scheduling permission cannot replace the focus even with a same-origin request").toBe(401);

        const crossSpace = await request.put("/api/v1/spaces/" + personalId + "/daily-focus/" + date + "/checkpoint", { headers: { Authorization: "Bearer " + schedulingToken }, data: { focusId: original.focus.id, expectedCheckpointId: next.id, dueAt: firstAt, reason: "Wrong space" } });
        expect(crossSpace.status(), "Scheduling permission is space-scoped").toBe(401);

        await page.getByRole("button", { name: "今日", exact: true }).click();
        await expect(page.locator("#focus-next-checkpoint"), "Owner sees the assistant's new checkpoint").not.toHaveText("未安排");
        await page.getByText("檢查點紀錄", { exact: false }).click();
        await expect(page.getByText("Shorter follow-up after progress review", { exact: false })).toBeVisible();

        await settings.open("外部助理");
        await settings.revokeAssistantToken("Checkpoint assistant");
        const revoked = await request.put("/api/v1/spaces/" + businessId + "/daily-focus/" + date + "/checkpoint", { headers: { Authorization: "Bearer " + schedulingToken }, data: { focusId: original.focus.id, expectedCheckpointId: next.id, dueAt: firstAt, reason: "Revoked access" } });
        expect(revoked.status(), "Revoked scheduling credentials cannot mutate checkpoints").toBe(401);
    } finally {
        await scheduler.close();
    }

    const planToken = await settings.issueAssistantToken("Planning assistant", "企業", ["安排每日 P 時間表"]);
    const planner = new RemoteMCPClient(endpoint, planToken);
    const timePlan = new TimePlanPage(page);
    try {
        await planner.connect();
        expect(await planner.tools(), "Explicit permission enables daily time planning").toContain("compass_update_time_plan");

        const focusState = await planner.call("compass_daily_focus", { date });
        const executionRecords = await planner.call("compass_execution_records", { from: date, to: date });
        const action = executionRecords.find((record: { title: string }) => record.title === "Prepare meeting notes");
        expect(action, "Assistant reads an actual compass action created in the browser").toBeDefined();

        const original = await planner.call("compass_time_blocks", { date });
        const upserts = [
            { title: "Article draft", startMinute: 540, durationMinutes: 120, objectiveId: focusState.focus.objectiveId, executionId: null },
            { title: "Client meeting", startMinute: 660, durationMinutes: 60, objectiveId: null, executionId: null },
            { title: action.title, startMinute: 780, durationMinutes: 30, objectiveId: null, executionId: action.id },
            { title: "Quick follow-up", startMinute: 810, durationMinutes: 15, objectiveId: null, executionId: null },
        ];
        const planned = await planner.call("compass_update_time_plan", { date, expectedBlocks: original, upserts, removeIds: [] });
        expect(planned, "Assistant saves linked work and adjacent short appointments together").toHaveLength(4);

        await page.getByRole("button", { name: "今日", exact: true }).click();
        await timePlan.verifyBlock("11:00 至 12:00 Client meeting");
        await timePlan.verifyShortBlocks(["13:00 至 13:30 Prepare meeting notes", "13:30 至 13:45 Quick follow-up"]);
        await timePlan.dragBlock("13:30 至 13:45 Quick follow-up", 12, "12:30 至 12:45 Quick follow-up");
        await timePlan.moveBlock("13:00 至 13:30 Prepare meeting notes", 840, "14:00 至 14:30 Prepare meeting notes");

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

        const crossSpace = await request.put("/api/v1/spaces/" + personalId + "/time-blocks/" + date, { headers: { Authorization: "Bearer " + planToken }, data: { expectedBlocks: [], upserts, removeIds: [] } });
        expect(crossSpace.status(), "Time plan permission is space-scoped").toBe(401);

        await settings.open("外部助理");
        await settings.revokeAssistantToken("Planning assistant");
        const revoked = await request.put("/api/v1/spaces/" + businessId + "/time-blocks/" + date, { headers: { Authorization: "Bearer " + planToken }, data: { expectedBlocks: revised, upserts: [], removeIds: [article.id] } });
        expect(revoked.status(), "Revoked time planning permission cannot change the plan").toBe(401);
    } finally {
        await planner.close();
    }

    await settings.open("外觀與主題");
    await page.getByLabel("主題").selectOption("3");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
    await switcher.select("企業");
    await daily.verifyCompassAppearance();
    await daily.verify("Business reflection", "Draft started");
    await daily.verifyCleanDailyView(date, businessId, "Business reflection");
    await switcher.select("企業");
    await expect(page.getByText("Complete an article draft", { exact: true })).toBeVisible();

    await daily.createLabeledDailyGoal("Review tomorrow's priorities", "Operational");
    const published = await (await page.request.get("/api/v1/spaces/" + businessId + "/objectives")).json();
    const quickGoal = published.goals.find((goal: { title: string }) => goal.title === "Review tomorrow's priorities");
    const operational = published.labels.find((label: { name: string }) => label.name === "Operational");

    expect(quickGoal, "Quick goal is published").toBeDefined();
    expect(quickGoal.labelIds, "Quick goal persists the selected label").toContain(operational.id);

    await daily.selectAndClearCore("Review tomorrow's priorities");
    const cleared = await (await page.request.get("/api/v1/spaces/" + businessId + "/daily-focus/" + date)).json();
    expect(cleared.focus, "Clearing the core persists an empty current focus").toBeNull();
    expect(cleared.checkIns[0].outcome, "Previous check-ins survive clearing the focus").toBe("Outline completed");
    expect(cleared.history.some((item: { objectiveId: number }) => item.objectiveId === quickGoal.id), "Cleared commitment remains in history").toBe(true);
    expect(cleared.checkpoints.find((item: { objectiveId: number }) => item.objectiveId === quickGoal.id)?.status, "Clearing cancels the pending checkpoint").toBe(CheckpointStatus.Cancelled);

    const editorCredential = await settings.issueAssistantToken("Objective editor", "企業", ["修改既有正式目標", "新增目標標籤"]);
    const objectiveEditor = new RemoteMCPClient(endpoint, editorCredential);
    try {
        await objectiveEditor.connect();
        expect(await objectiveEditor.tools(), "Goal write permission exposes its MCP tool").toContain("compass_update_objective");

        const plan = await objectiveEditor.call("compass_objectives");
        const goal = plan.goals.find((item: { id: number }) => item.id === quickGoal.id);
        const changes = { title: "Review revised priorities", description: goal.description + "\nhttps://example.test/card/123" };

        const updated = await objectiveEditor.call("compass_update_objective", { objectiveId: goal.id, expectedRevision: plan.revision, changes });
        expect(updated.goals.find((item: { id: number }) => item.id === goal.id), "The same objective receives only the requested changes").toEqual({ ...goal, ...changes });
        expect(updated.goals.filter((item: { id: number }) => item.id !== goal.id), "Other objectives remain unchanged").toEqual(plan.goals.filter((item: { id: number }) => item.id !== goal.id));

        await objectiveEditor.expectRejected("compass_update_objective", { objectiveId: goal.id, expectedRevision: plan.revision, changes }, "Compass API returned HTTP 409");
        await objectiveEditor.expectRejected("compass_update_objective", { objectiveId: goal.id, expectedRevision: updated.revision, changes: { customFields: [] } }, "Compass API returned HTTP 403");
        expect(await objectiveEditor.call("compass_objectives"), "The successful edit persists and rejected edits do not change it").toEqual(updated);

        const priorVersion = plan.versions.find((item: { setKey: string }) => item.setKey === "day:" + date.slice(0, 7));
        const historical = await objectiveEditor.call("compass_plan_version", { versionId: priorVersion.id });
        expect(historical.goals.find((item: { id: number }) => item.id === goal.id), "Previous publication remains immutable").toEqual(goal);

        const label = await objectiveEditor.call("compass_create_label", { name: "Customer research", color: "#336699" });
        const labeled = await objectiveEditor.call("compass_objectives");
        expect(labeled.labels, "The new label joins the space's existing labels").toEqual([...updated.labels, label]);

        await objectiveEditor.call("compass_update_objective", { objectiveId: goal.id, expectedRevision: labeled.revision, changes: { labelIds: [...goal.labelIds, label.id] } });

        const crossSpace = await request.post("/api/v1/spaces/" + personalId + "/labels", { headers: { Authorization: "Bearer " + editorCredential }, data: { name: "Wrong space", color: "#336699" } });
        expect(crossSpace.status(), "Label permission is space-scoped").toBe(401);

        await planning.open();
        await planning.verifyDailyGoalLabel(changes.title, "Customer research");
        const ownerDescription = changes.description + "\nOwner's draft note";
        await planning.editDailyDescription(changes.title, ownerDescription);

        const withDraft = await objectiveEditor.call("compass_objectives");
        expect(withDraft.hasDraft, "Assistant can detect an active owner draft").toBe(true);
        await objectiveEditor.expectRejected("compass_update_objective", { objectiveId: goal.id, expectedRevision: withDraft.revision, changes: { description: "Conflicting edit" } }, "Compass API returned HTTP 409");
        await planning.publish();

        const ownerPublished = await objectiveEditor.call("compass_objectives");
        expect(ownerPublished.goals.find((item: { id: number }) => item.id === goal.id).description, "Owner draft survives the assistant conflict and publishes").toBe(ownerDescription);
    } finally {
        await objectiveEditor.close();
    }

    const pdcaToken = await settings.issueMultiSpaceToken("PDCA assistant", [], ["每日 PDCA"]);
    const pdcaAssistant = new RemoteMCPClient(endpoint, pdcaToken);
    try {
        await pdcaAssistant.connect();
        expect(await pdcaAssistant.tools(), "Read-only PDCA grant excludes the writer").not.toContain("compass_update_personal_pdca");

        const bearer = { Authorization: "Bearer " + pdcaToken, Origin: endpoint.origin };
        const pdcaPath = "/api/v1/personal/daily-pdca/" + sharedDate;
        expect((await request.put(pdcaPath, { headers: bearer, data: { expectedRevision: 0, changes: [{ phase: 3, content: "Unauthorized" }] } })).status(), "Read-only PDCA token cannot write directly").toBe(401);

        await settings.setFullAssistantAccess("PDCA assistant", true);
        expect(await pdcaAssistant.tools(), "Existing credential discovers newly granted tools").toContain("compass_update_personal_pdca");

        const before = await pdcaAssistant.call("compass_personal_daily_summary", { date: sharedDate });
        const changed = { phase: 3, content: "Review results and adjust tomorrow's plan" };
        const updated = await pdcaAssistant.call("compass_update_personal_pdca", { date: sharedDate, expectedRevision: before.revision, changes: [changed] });
        expect(updated.pdca, "Only the requested PDCA phase is replaced").toEqual(before.value.pdca.map((item: { phase: number }) => item.phase === changed.phase ? changed : item));
        await pdcaAssistant.expectRejected("compass_update_personal_pdca", { date: sharedDate, expectedRevision: before.revision, changes: [changed] }, "Compass API returned HTTP 409");

        const persisted = await (await page.request.get("/api/v1/personal/daily-entries/" + sharedDate)).json();
        expect(persisted.value.pdca, "Owner reads saved PDCA").toEqual(updated.pdca);
        expect(persisted.value.weather, "Unrelated personal fields remain unchanged").toBe("晴朗");

        expect((await request.get("/api/v1/access-tokens", { headers: bearer })).status(), "Full access cannot manage credentials").toBe(401);
        expect((await request.get("/api/v1/personal/daily-entries/" + sharedDate, { headers: bearer })).status(), "Full access cannot read owner-only migration sources").toBe(401);

        await settings.setFullAssistantAccess("PDCA assistant", false);
        expect(await pdcaAssistant.tools(), "Removing full access restores original limited scopes").not.toContain("compass_update_personal_pdca");
        expect((await request.put(pdcaPath, { headers: bearer, data: { expectedRevision: updated.revision, changes: [changed] } })).status(), "Removing full access also revokes API write permission").toBe(401);
        expect((await pdcaAssistant.call("compass_personal_daily_summary", { date: sharedDate })).value.pdca, "Original token remains valid and can read PDCA").toEqual(updated.pdca);
        await settings.revokeAssistantToken("PDCA assistant");
    } finally {
        await pdcaAssistant.close();
    }

    const multiToken = await settings.issueMultiSpaceToken("Unified scheduling assistant", [
        { space: "企業", permissions: ["正式規劃與目標", "每日核心安排、檢查點及恢復點", "安排每日 P 時間表"] },
        { space: "個人", permissions: ["正式規劃與目標"] },
    ], ["讀取統一時間表", "安排統一時間表", "天氣、心情與健康狀態"]);
    const multi = new RemoteMCPClient(endpoint, multiToken);
    try {
        await multi.connect();
        const available = await multi.tools();
        expect(available).toContain("compass_update_personal_time_plan");
        expect(available).not.toContain("compass_personal_daily_focus");
        const authorizedSpaces = await multi.call("compass_spaces");
        expect(authorizedSpaces.map((space: { id: number }) => space.id).sort()).toEqual([personalId, businessId].sort());
        expect((await multi.call("compass_objectives", { spaceId: businessId })).goals.length).toBeGreaterThan(0);
        expect((await multi.call("compass_objectives", { spaceId: personalId })).goals).toEqual([]);
        await multi.expectRejected("compass_objectives", {}, "Compass API request failed");

        const current = await multi.call("compass_personal_time_plan", { date: sharedDate });
        expect(current.blocks.map((block: { title: string }) => block.title)).toEqual(["Business meeting", "Lunch"]);
        expect(current.busy).toEqual([{ startMinute: 600, durationMinutes: 30 }]);
        expect(JSON.stringify(current)).not.toContain("Personal reading");

        const status = await multi.call("compass_personal_daily_summary", { date: sharedDate });
        expect(status.value).toEqual({ weather: "晴朗", mood: "好", water: 3, exercise: true });
        expect(status).not.toHaveProperty("sources");

        const ownerBlocks = await (await page.request.get("/api/v1/personal/time-blocks/" + sharedDate)).json();
        const privateBlock = ownerBlocks.find((block: { title: string }) => block.title === "Personal reading");
        const businessBlock = current.blocks.find((block: { title: string }) => block.title === "Business meeting");
        const { date: omittedDate, ...upsert } = { ...businessBlock, startMinute: 630 };
        await multi.expectRejected("compass_update_personal_time_plan", { date: sharedDate, expected: current, upserts: [upsert], removeIds: [privateBlock.id] }, "Compass API returned HTTP 403");
        expect(await multi.call("compass_personal_time_plan", { date: sharedDate })).toEqual(current);

        const updated = await multi.call("compass_update_personal_time_plan", { date: sharedDate, expected: current, upserts: [upsert, { spaceId: null, title: "Buffer", startMinute: 780, durationMinutes: 30, objectiveId: null, executionId: null }], removeIds: [] });
        expect(updated.blocks.find((block: { id: number }) => block.id === businessBlock.id).startMinute).toBe(630);
        expect(updated.busy).toEqual(current.busy);
        await multi.expectRejected("compass_update_personal_time_plan", { date: sharedDate, expected: current, upserts: [], removeIds: [] }, "Compass API returned HTTP 409");
        const persisted = await (await page.request.get("/api/v1/personal/time-blocks/" + sharedDate)).json();
        expect(persisted.find((block: { id: number }) => block.id === privateBlock.id)).toEqual(privateBlock);

        const unauthorized = await request.get("/api/v1/personal/daily-entries/" + sharedDate, { headers: { Authorization: "Bearer " + multiToken } });
        expect(unauthorized.status(), "Shared status grant cannot access full journal or migration sources").toBe(401);
        await settings.revokeAssistantToken("Unified scheduling assistant");
        expect((await request.get("/api/v1/personal/time-plan/" + sharedDate, { headers: { Authorization: "Bearer " + multiToken } })).status()).toBe(401);
    } finally {
        await multi.close();
    }

    const writerToken = await settings.issueMultiSpaceToken("Execution assistant", [
        { space: "企業", permissions: ["正式規劃與目標", "執行記錄、指標及達成情況", "新增及修改執行記錄"] },
        { space: "個人", permissions: ["執行記錄、指標及達成情況"] },
    ], [], true);
    const writer = new RemoteMCPClient(endpoint, writerToken);
    try {
        await writer.connect();
        const available = await writer.tools();
        expect(available).toContain("compass_create_execution_record");
        expect(available).toContain("compass_update_execution_record");
        expect(available).toContain("compass_ensure_daily_goal_action");

        const ensured = await writer.call("compass_ensure_daily_goal_action", { spaceId: businessId, objectiveId: data.focus.objectiveId, date });
        expect(ensured.id).toBe(coreRecords.find((record: { directObjectiveId?: number }) => record.directObjectiveId === data.focus.objectiveId).id);
        await writer.expectRejected("compass_ensure_daily_goal_action", { spaceId: personalId, objectiveId: data.focus.objectiveId, date }, "Compass API returned HTTP 401");

        const input = { date, title: "Assistant meeting summary", content: "Draft notes", completion: null, effortMinutes: 20, objectiveIds: [quickGoal.id], measurements: [], compassItemIds: [], labelIds: [operational.id] };
        const record = await writer.call("compass_create_execution_record", { ...input, spaceId: businessId });
        expect(record.labelIds, "Assistant labels the work it records").toEqual([operational.id]);
        const changes = { content: "Confirmed meeting notes", completion: 2, effortMinutes: 25 };
        const updated = await writer.call("compass_update_execution_record", { spaceId: businessId, executionId: record.id, expected: record, changes });
        expect(updated).toEqual({ ...record, ...changes });
        await writer.expectRejected("compass_update_execution_record", { spaceId: businessId, executionId: record.id, expected: record, changes: { content: "Stale notes" } }, "Compass API returned HTTP 409");
        await writer.expectRejected("compass_create_execution_record", { ...input, labelIds: [99999999], spaceId: businessId }, "Compass API returned HTTP 404");
        await writer.expectRejected("compass_create_execution_record", { ...input, spaceId: personalId }, "Compass API returned HTTP 401");
        await writer.expectRejected("compass_update_execution_record", { spaceId: businessId, executionId: data.checkIns[0].executionId, expected: record, changes }, "Compass API returned HTTP 404");
        const headers = { Authorization: "Bearer " + writerToken };
        const path = "/api/v1/spaces/" + businessId + "/execution-records";
        expect((await request.delete(path + "/" + record.id, { headers: { ...headers, Origin: endpoint.origin } })).status()).toBe(401);

        await planning.returnToday();
        const card = page.locator(".space-execution-list .goal-card").filter({ hasText: record.title });
        await expect(card.getByText(changes.content, { exact: true })).toBeVisible();
        await card.getByRole("button", { name: "工作狀態與記錄" }).click();
        await expect(page.getByRole("dialog").getByLabel("執行結果／備註")).toHaveValue(changes.content);
        await page.getByRole("dialog").getByRole("button", { name: "取消", exact: true }).click();

        await settings.open("外部助理");
        await settings.revokeAssistantToken("Execution assistant");
        expect((await request.post(path, { headers, data: input })).status()).toBe(401);
    } finally {
        await writer.close();
    }

    await new ReviewPage(page).verifySharedAndSpaceReviews(switcher);
    await daily.verifyWeeklyDirectActions(personalId);

    const fullToken = await settings.issueMultiSpaceToken("Trusted full assistant", [], [], true, true);
    const fullAssistant = new RemoteMCPClient(endpoint, fullToken);
    const extraSpaces = ["Learning and research", "Long-term creative projects"];
    try {
        await fullAssistant.connect();
        expect(await fullAssistant.tools(), "New full-access token exposes PDCA writes").toContain("compass_update_personal_pdca");
        expect((await fullAssistant.call("compass_spaces")).map((space: { name: string }) => space.name), "Future spaces do not exist yet").not.toContain(extraSpaces[0]);

        await settings.createSpace(extraSpaces[0]);
        expect((await fullAssistant.call("compass_spaces")).map((space: { name: string }) => space.name), "Existing full token sees a newly created space").toContain(extraSpaces[0]);
        await settings.open("外部助理");
        await settings.revokeAssistantToken("Trusted full assistant");
    } finally {
        await fullAssistant.close();
    }
    for (const name of extraSpaces.slice(1)) {
        await settings.createSpace(name);
    }
    await planning.returnToday();
    await switcher.verifyResponsive(["個人", "企業", ...extraSpaces], extraSpaces[1]);
    await expect(page.locator("#journal")).toHaveValue("Business reflection");
    await switcher.select("個人");
    await expect(page.locator("#journal")).toHaveValue("Business reflection");

    await settings.open("帳號");
    await page.getByRole("button", { name: "登出", exact: true }).click();
    await expect(page.locator("#sign-in")).toBeVisible();
    expect((await page.request.get("/api/v1/spaces/" + businessId + "/daily-entries/" + date)).status()).toBe(401);
});
