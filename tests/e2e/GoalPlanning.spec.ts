import { PlanningCalendar } from "../../src/domain/PlanningCalendar.ts";
import { ContinuationKind } from "../../src/shared/ActionContracts.ts";
import { CheckpointStatus } from "../../src/shared/FocusContracts.ts";
import { Completion } from "../../src/shared/ExecutionContracts.ts";
import { Scale } from "../../src/shared/PlanningContracts.ts";
import { test, expect } from "./WorkspaceScenario.ts";
import { DailyPage, PlanningPage, ReviewPage, SettingsPage, SpaceSwitcherPage } from "./BrowserPages.ts";

test.beforeEach(async ({ page, scenario }) => {
    await scenario.open();
    await new SpaceSwitcherPage(page).select("企業");
});

test("Owner drafts a goal, publishes it and works on it from the compass", async ({ page, scenario }) => {
    const daily = new DailyPage(page);
    const planning = new PlanningPage(page);
    const title = "Prepare onboarding guide";
    const findGoal = (plan: { goals: { title: string }[] }) => plan.goals.find(goal => goal.title === title);

    await planning.open();
    await planning.createGoal(title);
    await expect(page.getByText("草稿已儲存", { exact: true })).toBeVisible();
    await page.reload();
    await new SpaceSwitcherPage(page).select("企業");
    await planning.open();
    await expect(page.locator(".goal-card").filter({ hasText: title }), "Automatically saved draft survives reload").toBeVisible();

    expect(findGoal(await scenario.read(scenario.businessPath("objectives"))), "A draft stays out of the published plan").toBeUndefined();
    const draft = findGoal(await scenario.read(scenario.businessPath("planning-draft")));
    expect(draft, "Optional assessment is persisted without requiring answers").toMatchObject({ customFields: [{ definition: { name: "工作必要性評估" }, values: [] }] });

    await planning.publish();
    await planning.verifyEditorDialog(title);
    await planning.returnToday();
    await daily.verifySearchableCompassReference(title);
    await planning.open();
    await planning.verifyGoalExecutionHistory(title);
    await planning.returnToday();
    await daily.verifySearchableGoalPicker(title);
});

test("Owner labels an action, records its details and continues it on the next day", async ({ page, scenario }) => {
    const daily = new DailyPage(page);
    const settings = new SettingsPage(page);
    const firstCell = page.locator(".compass-cell").first();
    await scenario.write("POST", scenario.businessPath("dimensions"), { name: "Field research" });

    const title = "Prepare meeting notes";
    await daily.addAction(title, "Ask about the project timeline", "Operational");
    await daily.verifyActionLabel(title, "Operational");
    await daily.verifyCompactExecution(title, "Ask about the project timeline");
    await daily.relabelAction(title, "Operational", "Strategy");
    await daily.verifySearchableExistingRecord(title);

    await settings.replaceCompassDimension(1, "Field research");
    await expect(firstCell.getByText("Field research", { exact: true })).toBeVisible();
    await expect(page.getByText("其他面向 · 網站及系統", { exact: true }), "Unselected dimensions retain daily history").toBeVisible();
    await settings.replaceCompassDimension(1, "網站及系統");
    await expect(firstCell.getByText(title, { exact: true }), "Reselecting a dimension restores its original action references").toBeVisible();

    const { labels } = await scenario.read(scenario.businessPath("objectives"));
    const strategy = labels.find((label: { name: string }) => label.name === "Strategy");
    const action = (await scenario.readBusinessRecords()).find((record: { title: string }) => record.title === title);
    expect(action, "Note edits, completion and relabeling keep one action with its latest label").toMatchObject({ labelIds: [strategy.id] });

    const date = PlanningCalendar.addDays(scenario.date, 1);
    const [continued] = await scenario.write("POST", scenario.businessPath("action-continuations"), { date, sourceDate: scenario.date, choices: [{ kind: ContinuationKind.Action, sourceId: action.id }] });
    expect(continued, "An unfinished action keeps its label on the next day").toMatchObject({ date, title, labelIds: [strategy.id] });
});

test("Owner reopens an action right after saving and sees the saved note", async ({ page }) => {
    const daily = new DailyPage(page);
    await daily.addAction("Call the supplier", "Ask about delivery", "Operational");
    await daily.verifyImmediateReopen("Call the supplier", "Delivery confirmed for Friday");
});

test("Owner sees only the chosen labels until opening the full list", async ({ page, scenario }) => {
    const [specialist] = await Promise.all(["專才", "管理者", "企業家"].map(name => scenario.write("POST", scenario.businessPath("labels"), { name, color: "#176b68" })));
    await scenario.addCompassAction("Publish the announcement", [specialist.id]);
    await page.reload();
    await new SpaceSwitcherPage(page).select("企業");

    await new DailyPage(page).verifyCompactLabels("Publish the announcement", "專才", "企業家");
});

test("Owner switches the core to a labeled daily goal, clears it and reviews the week", async ({ page, scenario }) => {
    const daily = new DailyPage(page);
    const title = "Review tomorrow's priorities";
    await scenario.startFocusedWork("Draft quarterly report", "Report outline completed");

    await daily.createLabeledDailyGoal(title, "Operational");
    const published = await scenario.read(scenario.businessPath("objectives"));
    const goal = published.goals.find((item: { title: string }) => item.title === title);
    const operational = published.labels.find((label: { name: string }) => label.name === "Operational");
    expect(goal, "Quick goal is published with the selected label").toMatchObject({ labelIds: [operational.id] });

    await daily.selectAndClearCore(title);
    const cleared = await scenario.read(scenario.businessPath("daily-focus/" + scenario.date));
    expect(cleared.focus, "Clearing the core persists an empty current focus").toBeNull();
    expect(cleared.checkIns[0].outcome, "Previous check-ins survive clearing the focus").toBe("Report outline completed");
    expect(cleared.history.some((item: { objectiveId: number }) => item.objectiveId === goal.id), "Cleared commitment remains in history").toBe(true);
    expect(cleared.checkpoints.find((item: { objectiveId: number }) => item.objectiveId === goal.id)?.status, "Clearing cancels the pending checkpoint").toBe(CheckpointStatus.Cancelled);

    await new ReviewPage(page).verifySharedAndSpaceReviews(new SpaceSwitcherPage(page), title);
});

test("Owner's weekly habit counts each exercise once", async ({ page, scenario }) => {
    await new DailyPage(page).verifyWeeklyDirectActions(scenario.personalId);
});

test("Owner commits to a quarter goal and sees the quarter's result", async ({ page, scenario }) => {
    const planning = new PlanningPage(page);
    const title = "Hand over customer support";

    await planning.open();
    await planning.planQuarterGoal(title, scenario.date);
    await planning.publish();

    await page.reload();
    await new SpaceSwitcherPage(page).select("企業");
    await planning.open();
    await planning.verifyQuarter(title, scenario.date);

    const { goals } = await scenario.read(scenario.businessPath("objectives"));
    const goal = goals.find((item: { title: string }) => item.title === title);
    expect(goal.scale, "The published goal belongs to the quarter level").toBe(Scale.Quarter);

    await scenario.write("POST", scenario.businessPath("execution-records"), {
        date: goal.period, title: "Support team took over", content: "", completion: Completion.Done, objectiveIds: [goal.id], measurements: [], compassItemIds: [],
    });
    await new ReviewPage(page).verifyQuarterAchievement(new SpaceSwitcherPage(page), title);
});

test("Owner fixes a seven-year horizon and finds dimensions without a destination", async ({ page, scenario }) => {
    const planning = new PlanningPage(page);
    const endDate = Number(scenario.date.slice(0, 4)) + 7 + "-12-31";
    const visions = ["The company runs without me", "Three strategy days, two family days"];
    for (const name of ["Company independence", "Team culture"]) {
        await scenario.write("POST", scenario.businessPath("dimensions"), { name });
    }

    await planning.open();
    await planning.setHorizon(endDate, visions[0], visions[1]);
    await planning.addHorizonGoal("Managers lead every department", "Company independence");
    await planning.publish();

    await page.reload();
    await new SpaceSwitcherPage(page).select("企業");
    await planning.open();
    await planning.verifyHorizon(endDate, visions);

    await expect(planning.horizonRow("Company independence").getByRole("button", { name: "Managers lead every department", exact: true })).toBeVisible();
    await expect(planning.horizonRow("Team culture").getByText("尚無目標", { exact: true }), "A dimension without a destination stands out").toBeVisible();

    const horizon = { endDate, yearVision: visions[0], weekVision: visions[1] };
    const backup = await scenario.read(scenario.businessPath("exports?period=5&date=" + scenario.date));
    expect(backup.horizon, "The private export contains the horizon").toMatchObject(horizon);

    const token = await new SettingsPage(page).issueMultiSpaceToken("Horizon assistant", [{ space: "企業", permissions: ["正式規劃與目標"] }], [], true);
    const assistant = await scenario.connectAssistant(token);
    expect(await assistant.call("compass_horizon"), "The assistant plans toward the same end date").toMatchObject(horizon);
    expect(await scenario.requestAsAssistant(token, "PUT", scenario.businessPath("horizon"), horizon), "Only the owner moves the horizon").toBe(401);
});
