import { ReviewPeriod } from "../../src/shared/ReviewContracts.ts";
import { PlanningPage, ReviewPage, SpaceSwitcherPage } from "./BrowserPages.ts";
import { test, expect } from "./WorkspaceScenario.ts";

test.beforeEach(async ({ scenario }) => {
    await scenario.open();
});

/** Regression: every later save of the planning page failed and reloading discarded the owner's edit. */
test("Owner's goal edit and the assistant's update of the same goal are both kept", async ({ page, scenario }) => {
    const planning = new PlanningPage(page);
    const goal = await scenario.publishDailyGoal("Choose a delivery partner");
    await new SpaceSwitcherPage(page).select("企業");
    await planning.open();
    await planning.beginDailyDescription(goal.title, "Owner prefers a local company");

    const { revision } = await scenario.read(scenario.businessPath("objectives"));
    await scenario.write("PUT", scenario.businessPath("objectives/" + goal.id), { expectedRevision: revision, changes: { description: "Assistant compared three quotes", deadline: scenario.date } });
    await planning.confirmGoal();

    await expect(page.getByText("草稿已儲存", { exact: true }), "The edit is saved without a retry").toBeVisible();
    await expect(page.getByText(/兩份文字都已保留/), "The owner is asked to tidy the description").toContainText(goal.title);
    await planning.expectDescription(goal.title, ["Assistant compared three quotes", "Owner prefers a local company"]);

    await planning.publish();
    const saved = (await scenario.read(scenario.businessPath("objectives"))).goals.find((item: { id: number }) => item.id === goal.id);
    expect(saved, "Fields only the assistant changed stay changed").toMatchObject({ deadline: scenario.date });
});

/** Regression: a daily goal added elsewhere blocked every later save of the planning page. */
test("Goals added in the planning page and elsewhere at the same time are all kept", async ({ page, scenario }) => {
    const planning = new PlanningPage(page);
    await new SpaceSwitcherPage(page).select("企業");
    await planning.open();
    await planning.beginDailyGoal("Write the partner brief");

    await scenario.publishDailyGoal("Call the partner");
    await planning.confirmGoal();
    await expect(page.getByText("草稿已儲存", { exact: true })).toBeVisible();
    await expect(page.getByText(/兩份文字都已保留/), "Separate goals need no tidying").toHaveCount(0);

    await planning.publish();
    const titles = (await scenario.read(scenario.businessPath("objectives"))).goals.map((goal: { title: string }) => goal.title);
    expect(titles).toEqual(expect.arrayContaining(["Write the partner brief", "Call the partner"]));
});

/** Regression: the review saved last silently replaced the review saved first. */
test("A review written in two windows keeps both texts", async ({ page, scenario }) => {
    const phone = await page.context().newPage();
    await phone.clock.setFixedTime(new Date(scenario.date + "T09:00:00+08:00"));
    await phone.goto("/");

    const [computerReview, phoneReview] = [new ReviewPage(page), new ReviewPage(phone)];
    await phoneReview.write("Written on the phone", "");
    await computerReview.write("Written on the computer", "Plan breaks first");
    await phoneReview.save();
    await phoneReview.expectSaved();

    await computerReview.save();
    await expect(page.getByText(/兩份文字都已保留/), "The owner is asked to tidy the reflection").toContainText("回顧");
    await expect(page.locator("#review-reflection")).toHaveValue(/Written on the phone[\s\S]*Written on the computer/);

    await computerReview.save();
    await computerReview.expectSaved();
    const { note } = await scenario.read("personal/period-reviews?period=" + ReviewPeriod.Week + "&date=" + scenario.date);
    expect(note.reflection).toMatch(/Written on the phone[\s\S]*Written on the computer/);
    expect(note.improvement, "A field written in one window is kept as is").toBe("Plan breaks first");
});

/** Regression: the horizon saved last silently replaced the visions saved first. */
test("Seven-year visions written in two windows are both kept", async ({ page, scenario }) => {
    const phone = await page.context().newPage();
    await phone.clock.setFixedTime(new Date(scenario.date + "T09:00:00+08:00"));
    await phone.goto("/");

    const windows = [page, phone].map(window => ({ switcher: new SpaceSwitcherPage(window), planning: new PlanningPage(window) }));
    for (const { switcher, planning } of windows) {
        await switcher.select("個人");
        await planning.open();
    }

    const [computer, handheld] = windows.map(window => window.planning);
    await computer.beginHorizonVisions("A quiet house by the sea", "");
    await handheld.beginHorizonVisions("Three months of travel", "Two family days");
    await handheld.saveHorizon();
    await expect(handheld.horizonDialog).toHaveCount(0);

    await computer.saveHorizon();
    await expect(computer.horizonDialog.getByText(/兩份文字都已保留/), "The owner is asked to tidy the vision").toContainText("7 年後的一年");
    await computer.saveHorizon();
    await expect(computer.horizonDialog).toHaveCount(0);

    const horizon = await scenario.read("spaces/" + scenario.personalId + "/horizon");
    expect(horizon.yearVision).toMatch(/Three months of travel[\s\S]*A quiet house by the sea/);
    expect(horizon.weekVision, "A vision written in one window is kept as is").toBe("Two family days");
});
