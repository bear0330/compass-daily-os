import { test, expect } from "./WorkspaceScenario.ts";
import { Phase } from "../../src/shared/Contracts.ts";
import { DailyPage, SettingsPage, SpaceSwitcherPage } from "./BrowserPages.ts";

test.beforeEach(async ({ scenario }) => {
    await scenario.open();
});

test("Owner's daily text survives reloads, failed saves and date changes", async ({ page, scenario }) => {
    const daily = new DailyPage(page);

    await daily.verifyAutomaticReflection();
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

test("Owner ticks the days on which the wish list was read", async ({ page }) => {
    const daily = new DailyPage(page);
    const tick = page.getByRole("button", { name: "今天看過願望清單", exact: true });
    await expect(tick, "A new day starts unread").toHaveAttribute("aria-pressed", "false");

    await tick.click();
    await daily.waitForDailySave();
    await page.reload();
    await expect(tick, "One tap is enough to keep it").toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "今日運動", exact: true }), "The habits are ticked separately").toHaveAttribute("aria-pressed", "false");

    await page.getByRole("button", { name: "後一天" }).click();
    await expect(tick, "Every day has its own tick").toHaveAttribute("aria-pressed", "false");
});

test("Owner sees rarely used sections only when they hold something", async ({ page }) => {
    const daily = new DailyPage(page);
    const notes = daily.section("今日目標與自由筆記");
    const others = daily.section("其他今日安排與記錄");
    await expect(notes, "An empty day starts folded").not.toHaveAttribute("open");
    await expect(others).not.toHaveAttribute("open");

    await daily.writeJournal("A thought worth keeping");
    await daily.waitForDailySave();

    await daily.openSection("其他今日安排與記錄");
    await others.getByRole("button", { name: "＋ 新增執行記錄" }).first().click();
    const dialog = page.getByRole("dialog", { name: "執行記錄" });
    await dialog.getByLabel("行動名稱").fill("Call the accountant");
    await dialog.getByRole("button", { name: "儲存執行記錄" }).click();
    await expect(others.getByText("Call the accountant")).toBeVisible();

    await page.reload();
    await expect(notes, "Written notes are open right away").toHaveAttribute("open");
    await expect(page.locator("#journal")).toHaveValue("A thought worth keeping");
    await expect(others.getByText("Call the accountant")).toBeVisible();

    await page.getByRole("button", { name: "後一天" }).click();
    await expect(notes, "The next day is empty again").not.toHaveAttribute("open");
    await expect(others).not.toHaveAttribute("open");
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
    await new DailyPage(page).writeJournal("Shared across every space");
    await new SpaceSwitcherPage(page).verifyResponsive(names, overflowName);
    await expect(page.locator("#journal")).toHaveValue("Shared across every space");
});

test("Owner keeps writing in the compass while an assistant updates the same day", async ({ page, scenario }) => {
    const daily = new DailyPage(page);
    const switcher = new SpaceSwitcherPage(page);
    const token = await new SettingsPage(page).issueMultiSpaceToken("Morning log assistant", [], ["每日 PDCA"], true, true);
    const assistant = await scenario.connectAssistant(token);

    await page.goto("/");
    await daily.reflection(0).fill("Call two old friends");
    await daily.waitForDailySave();

    const summary = await assistant.call("compass_personal_daily_summary", { date: scenario.date });
    await assistant.call("compass_update_personal_pdca", { date: scenario.date, expectedRevision: summary.revision, changes: [{ phase: Phase.Check, content: "Assistant logged the morning" }] });

    const thoughts = "Call two old friends\n" + "A long thought about friendship. ".repeat(40);
    await daily.reflection(0).fill(thoughts);
    await switcher.select("企業");
    await daily.reflection(0).fill("Business idea");
    await scenario.expectSavedReflection(scenario.businessId, "Business idea");
    await scenario.expectSavedReflection(scenario.personalId, thoughts);
    await expect(page.getByRole("button", { name: "重新讀取最新紀錄" }), "The owner is never asked to discard text").toHaveCount(0);

    await page.reload();
    await switcher.select("個人");
    await expect(daily.reflection(0), "The long personal text is saved").toHaveValue(thoughts);
    await expect(page.locator("#pdca-3"), "The assistant's update is kept as well").toHaveValue("Assistant logged the morning");
    await switcher.select("企業");
    await expect(daily.reflection(0)).toHaveValue("Business idea");
});

test("Owner's text is saved after the answer to an earlier save was lost", async ({ page, scenario }) => {
    const daily = new DailyPage(page);
    const reconnect = await daily.loseNextSaveResponse();
    await daily.reflection(1).fill("First thought, then a detail");
    await reconnect();

    const revised = "First clearer thought, then a detail";
    await daily.reflection(1).fill(revised);
    await scenario.expectSavedReflection(scenario.personalId, revised);

    await page.reload();
    await expect(daily.reflection(1), "The owner's own earlier save is not treated as someone else's").toHaveValue(revised);
});

test("Owner keeps both texts after writing in the same cell on two devices", async ({ page, scenario }) => {
    const daily = new DailyPage(page);
    const phone = await page.context().newPage();
    await phone.clock.setFixedTime(new Date(scenario.date + "T09:00:00+08:00"));
    await phone.goto("/");

    const phoneDaily = new DailyPage(phone);
    await phoneDaily.reflection(2).fill("Written on the phone");
    await phoneDaily.waitForDailySave();

    await daily.reflection(2).fill("Written on the computer");
    await expect(page.getByText(/兩份文字都已保留/), "The owner learns which field needs tidying").toBeVisible();
    await scenario.expectSavedReflection(scenario.personalId, /Written on the phone[\s\S]*Written on the computer/);
});
