import { test, expect, Workday } from "./WorkspaceScenario.ts";
import { DailyPage, FocusPage, LoginPage, PlanningPage, SettingsPage, SpaceSwitcherPage } from "./BrowserPages.ts";

test.use({ workday: Workday.Current, storageState: { cookies: [], origins: [] } });

test("Owner publishes an outcome, records progress and lets an assistant follow the work", async ({ page, scenario }) => {
    const login = new LoginPage(page);
    const daily = new DailyPage(page);
    const planning = new PlanningPage(page);
    const settings = new SettingsPage(page);
    const goalTitle = "Publish service introduction";

    await login.signIn();
    await scenario.loadSpaces();
    await new SpaceSwitcherPage(page).select("企業");
    await planning.open();
    await planning.createGoal(goalTitle);
    await planning.publish();
    await planning.returnToday();

    const focus = new FocusPage(page);
    await focus.commit(goalTitle, "Complete an article draft");
    await daily.verifySectionOrder();
    await focus.recordProgress("Outline completed");
    await daily.record("Business reflection", "Draft started");

    const focusPath = scenario.businessPath("daily-focus/" + scenario.date);
    const state = await scenario.read(focusPath);
    const records = await scenario.readBusinessRecords();
    expect(state.focus.budgetMinutes, "The commitment keeps its time budget").toBe(180);
    expect(records.filter((record: { directObjectiveId?: number }) => record.directObjectiveId === state.focus.objectiveId), "Core selection also creates exactly one direct action").toHaveLength(1);
    expect(records.filter((record: { id: number }) => record.id === state.checkIns[0].executionId), "Check-in creates exactly one shared execution event").toHaveLength(1);

    const token = await settings.issueAssistantToken("Following assistant", "企業");
    const assistant = await scenario.connectAssistant(token);
    expect((await assistant.call("compass_objectives")).goals.map((goal: { title: string }) => goal.title), "Remote assistant sees published business goals").toContain(goalTitle);
    expect((await assistant.call("compass_daily_focus", { date: scenario.date })).checkIns[0].outcome, "MCP reads the persisted browser check-in").toBe("Outline completed");

    await settings.revokeAssistantToken("Following assistant");
    expect(await scenario.initializeMCP("Bearer " + token), "Revocation prevents further MCP requests").toBe(401);

    await page.reload();
    await daily.verify("Business reflection", "Draft started");
    await login.signOut();
    expect((await page.request.get("/api/v1/" + focusPath)).status(), "Signing out ends private access").toBe(401);
});
