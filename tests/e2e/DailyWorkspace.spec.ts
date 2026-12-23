import { test, expect } from "./WorkspaceScenario.ts";
import { DailyPage, SettingsPage, SpaceSwitcherPage } from "./BrowserPages.ts";

test.beforeEach(async ({ scenario }) => {
    await scenario.open();
});

test("Owner's daily text survives reloads, failed saves, concurrent edits and date changes", async ({ page, scenario }) => {
    const daily = new DailyPage(page);

    await daily.verifyAutomaticReflection();
    await daily.verifyConcurrentDailyChange(scenario.origin);
    await daily.verifyWorkdayNavigation();
    await expect(page.locator("#journal")).toHaveValue("");
});

test("Owner writes long reflections, a mood note and picks active goals in the personal compass", async ({ page }) => {
    await new DailyPage(page).verifyCompassAppearance();
});

test("Owner shares one day across spaces while each space keeps its own notes", async ({ page, scenario }) => {
    const daily = new DailyPage(page);
    const switcher = new SpaceSwitcherPage(page);

    await page.getByText("此空間的目標與筆記", { exact: true }).click();
    await page.locator("#space-journal").fill("Personal-only note");
    await daily.record("Personal reflection", "Completed the morning reflection");
    await page.locator("#journal").fill("Unsaved shared reflection");
    await switcher.select("企業");
    await expect(page.locator("#journal")).toHaveValue("Unsaved shared reflection");
    await expect(page.locator("#space-journal")).toHaveValue("");

    await page.locator("#space-journal").fill("Business-only note");
    await daily.record("Shared reflection", "Completed the morning reflection");

    const entry = "daily-entries/" + scenario.date;
    expect((await scenario.read("spaces/" + scenario.personalId + "/" + entry)).journal).toBe("Personal-only note");
    expect((await scenario.read(scenario.businessPath(entry))).journal).toBe("Business-only note");
    await daily.verifyCleanDailyView(scenario.date, scenario.businessId, "Shared reflection");

    const [compass] = await scenario.read(scenario.businessPath("compasses"));
    expect(compass.items.map((item: { label: string }) => item.label), "Enterprise compass keeps the configured order").toEqual(["網站及系統", "集客及行銷", "資金及策略", "經營品牌", "企業核心問題", "情緒習慣、思考習慣、行為習慣", "內容及商品", "使命及願景", "團隊及社群"]);
    const { dimensions } = await scenario.read(scenario.businessPath("planning-draft"));
    expect(dimensions.map((item: { id: number }) => item.id), "Compass uses the same dimension IDs as planning").toEqual(expect.arrayContaining(compass.items.map((item: { dimensionId: number }) => item.dimensionId)));
});

test("Owner plans one timeline across spaces and keeps shared status in a single record", async ({ page, scenario }) => {
    const daily = new DailyPage(page);

    await daily.verifyPersonalDaily(scenario.date, scenario.origin);
    await daily.verifyRetiredDailyWrite(scenario.date, scenario.origin, scenario.businessId);
    await daily.verifyPersonalTimePlan(scenario.date, scenario.origin, scenario.personalId, scenario.businessId);
});

test("Owner keeps the night theme while writing in the enterprise compass", async ({ page }) => {
    await new SettingsPage(page).open("外觀與主題");
    await page.getByLabel("主題").selectOption("3");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");

    await new SpaceSwitcherPage(page).select("企業");
    await new DailyPage(page).verifyCompassAppearance();
});

test("Owner adds management spaces and reaches them on wide and narrow screens", async ({ page, scenario }) => {
    const settings = new SettingsPage(page);
    const overflowName = "Long-term creative projects";
    await settings.createSpace("Learning and research");
    await settings.createSpace(overflowName);

    const names = (await scenario.read("spaces")).map((space: { name: string }) => space.name);
    await page.getByRole("button", { name: "今日", exact: true }).click();
    await page.locator("#journal").fill("Shared across every space");
    await new SpaceSwitcherPage(page).verifyResponsive(names, overflowName);
    await expect(page.locator("#journal")).toHaveValue("Shared across every space");
});
