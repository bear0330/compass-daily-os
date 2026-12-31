import { PlanningCalendar } from "../../src/domain/PlanningCalendar.ts";
import { Phase } from "../../src/shared/Contracts.ts";
import { Scale } from "../../src/shared/PlanningContracts.ts";
import { test, expect, Workday } from "./WorkspaceScenario.ts";
import { BottleneckPage, DailyPage, PlanningPage, SettingsPage, SpaceSwitcherPage } from "./BrowserPages.ts";

// Publishing asks about the week under way and the next one, so these goals sit in the coming week.
test.use({ workday: Workday.Upcoming });

test("Owner names what blocks the month, works on it daily and decides next week's bottleneck in the review", async ({ page, scenario }) => {
    const planning = new PlanningPage(page);
    const bottleneck = new BottleneckPage(page);
    const settings = new SettingsPage(page);
    const switcher = new SpaceSwitcherPage(page);
    const spaceName = "Consulting";
    const problem = "Too few decision makers agree to talk";

    await scenario.open();
    await settings.createSpace(spaceName);
    const space = (await scenario.read("spaces")).find((item: { name: string }) => item.name === spaceName);
    const root = "spaces/" + space.id + "/";

    await test.step("Goals are published only after their bottleneck is written", async () => {
        await planning.open();
        await switcher.select(spaceName);
        await planning.planPeriodGoal("Win the first paying client", "月", scenario.date);
        await planning.planPeriodGoal("Talk to four companies", "週", scenario.date);

        await page.getByRole("button", { name: "正式儲存", exact: true }).click();
        await expect(bottleneck.dialog.getByText("目標：Win the first paying client", { exact: true }), "The question starts from the month's goal").toBeVisible();

        await bottleneck.dialog.getByRole("button", { name: "取消", exact: true }).click();
        await expect(page.getByText(/還沒正式儲存/)).toBeVisible();
        expect((await scenario.read(root + "objectives")).goals, "Nothing is published without a bottleneck").toEqual([]);

        await page.getByRole("button", { name: "正式儲存", exact: true }).click();
        await bottleneck.write(problem, "No first meeting is booked", "Ask two clients for an introduction");

        await expect(bottleneck.dialog.getByText(problem, { exact: true }), "The week starts from the month's bottleneck").toBeVisible();
        await expect(bottleneck.dialog.getByRole("button", { name: "儲存瓶頸" }), "The owner has to say whether it still holds").toBeDisabled();
        await bottleneck.choose("還在");
        await bottleneck.save();

        await expect(page.getByText("正式版本已儲存", { exact: true })).toBeVisible();
        await expect(planning.periodColumn("週", scenario.date).getByRole("button", { name: "瓶頸：" + problem })).toBeVisible();
    });

    await test.step("The day shows the bottleneck and records whether the core works on it", async () => {
        const { goals } = await scenario.read(root + "objectives");
        const goal = goals.find((item: { title: string }) => item.title === "Talk to four companies");
        const focusPath = root + "daily-focus/" + scenario.date;
        const commitment = { objectiveId: goal.id, outcome: "Book two meetings", budgetMinutes: null, checkpointAt: null, nextAction: "", reason: "" };
        await scenario.write("PUT", focusPath, commitment);

        await page.goto("/");
        await switcher.select(spaceName);
        await expect(page.locator(".compass-cell[data-center=true]").getByText("瓶頸：" + problem, { exact: true })).toBeVisible();

        const mark = page.getByRole("group", { name: "今天的核心有處理瓶頸嗎？" });
        await mark.getByRole("button", { name: "有", exact: true }).click();
        await expect(mark.getByRole("button", { name: "有", exact: true })).toHaveAttribute("aria-pressed", "true");

        await page.locator("#pdca-" + Phase.Check).fill("They do not see what AI can do for them");
        await new DailyPage(page).waitForDailySave();

        await scenario.write("PUT", focusPath, { ...commitment, budgetMinutes: 90 });
        expect((await scenario.read(focusPath)).focus.onBottleneck, "Adjusting the day keeps the mark").toBe(true);
    });

    await test.step("The weekly review brings the days together and sets the next week", async () => {
        await page.reload();
        await page.getByRole("button", { name: "週期回顧", exact: true }).click();
        const review = page.getByRole("region", { name: spaceName + "的瓶頸", exact: true });
        await expect(review.getByText("有核心目標的 1 天裡，1 天在處理這個瓶頸。")).toBeVisible();
        await expect(page.getByRole("region", { name: "每天寫下的 C" }).getByText("They do not see what AI can do for them")).toBeVisible();

        await review.getByRole("button", { name: "決定下週的瓶頸" }).click();
        await bottleneck.choose("解開了");
        await bottleneck.write("Companies do not see the value", "Three of four gave the same answer", "Show one finished example");
        await expect(review.getByText(/解開了 · Companies do not see the value/)).toBeVisible();
    });

    await test.step("The assistant plans with the same bottleneck and cannot overwrite a newer one", async () => {
        const token = await settings.issueMultiSpaceToken("Bottleneck assistant", [{ space: spaceName, permissions: ["正式規劃與目標", "修改既有正式目標"] }], [], true);
        const assistant = await scenario.connectAssistant(token);
        const saved = await assistant.call("compass_bottlenecks");
        expect(saved.map((item: { content: string }) => item.content)).toEqual([problem, problem, "Companies do not see the value"]);

        const nextWeek = PlanningCalendar.addDays(PlanningCalendar.weekStart(scenario.date), 7);
        const stale = { scale: Scale.Week, period: nextWeek, expected: null, value: { content: "Guess", evidence: "None", nextAction: "None", change: null } };
        expect(await scenario.requestAsAssistant(token, "PUT", root + "bottlenecks", stale)).toBe(409);
        expect(await scenario.requestAsAssistant(token, "GET", "personal/daily-checks?from=" + scenario.date + "&to=" + scenario.date), "Personal checks stay with the owner").toBe(401);
    });
});
