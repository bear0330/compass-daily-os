import { test, expect } from "./WorkspaceScenario.ts";
import { AwarenessPage, DailyPage, SettingsPage } from "./BrowserPages.ts";

test.beforeEach(async ({ scenario }) => {
    await scenario.open();
});

test("Owner notes thoughts during the day, picks some in the evening and meets the decision next morning", async ({ page, scenario }) => {
    const book = new AwarenessPage(page);
    const impatient = "不耐煩，開會，被打斷";
    const listened = "先聽完，同事，報告進度";

    await page.getByRole("button", { name: "目標規劃", exact: true }).click();
    await book.captureByKeyboard("-" + impatient);
    await page.getByRole("button", { name: "今日", exact: true }).click();
    await book.captureAtTop(listened, "＋ 善念");
    await book.verifyCompactDay();

    await book.openFromPDCA("六時書");
    await expect(book.note(impatient).getByLabel("煩惱"), "A leading minus marks the thought as unwholesome").toBeVisible();
    await expect(book.note(listened).getByLabel("善念"), "The new note is there without reloading").toBeVisible();

    await book.addTodo(impatient, "下午把他的話聽完");
    await book.note(impatient).getByRole("checkbox").check();
    await book.openNote(impatient);
    await book.dialog.getByLabel("種子").selectOption({ label: "忍辱" });
    await book.saveDialog();
    await book.close();

    await book.openFromPDCA("從六時書決定");
    await book.pick("今天最好的", listened).check();
    await book.addBestToJournal();
    await book.pick("最想改進的", impatient).check();
    await book.writeNextTime("先問他卡在哪裡");
    await book.arrangeAction("找他把話說完", "朋友與交際圈（社會）");
    await book.close();
    await new DailyPage(page).waitForDailySave();

    await page.reload();
    await expect(page.locator("#success"), "The best moment reaches the success journal").toHaveValue(listened);

    await book.openFromHeading("看六時書");
    await expect(book.note(impatient).getByText("忍辱", { exact: true })).toBeVisible();
    await expect(book.note(impatient).getByRole("checkbox"), "The finished follow-up stays ticked").toBeChecked();
    await book.close();

    await page.getByRole("button", { name: "後一天", exact: true }).click();
    await book.openFromHeading(/^前一天的決定/);
    await expect(book.dialog).toContainText("下次：先問他卡在哪裡");
    await expect(book.dialog).toContainText("今天要做：找他把話說完");
    await book.close();

    const cell = page.locator(".compass-cell").filter({ hasText: "朋友與交際圈（社會）" });
    await expect(cell.getByText("找他把話說完", { exact: true }), "The action waits in the chosen cell").toBeVisible();
    await new DailyPage(page).tickAction("找他把話說完");

    await book.openFromHeading(/^前一天的決定/);
    await expect(book.dialog, "Ticking the action as ordinary work answers the thought").toContainText("（已完成）");
    await book.close();

    await book.openFromHeading("看六時書");
    await expect(book.note(impatient), "The new day has its own page").toHaveCount(0);
    await book.showDay("前日");
    await expect(book.note(impatient)).toBeVisible();
    await expect(book.note(listened)).toBeVisible();

    const exported = await scenario.read("personal/exports?period=1&date=" + scenario.date);
    expect(exported.days[0].awarenessNotes.map((note: { positive: string; negative: string }) => note.positive || note.negative), "The private export includes the page").toEqual([impatient, listened]);
    const review = await scenario.read("personal/period-reviews?period=1&date=" + scenario.date);
    expect(review.recordedEvents, "Thoughts are not counted as work").toBe(0);
});

test("Owner keeps at most three picks and earlier notes keep a removed theme's name", async ({ page, scenario }) => {
    const book = new AwarenessPage(page);
    const { themes } = await scenario.read("personal/awareness-days/" + scenario.date);
    const generosity = themes.find((theme: { name: string }) => theme.name === "布施");
    const moments = ["第一件", "第二件", "第三件", "第四件"];

    for (const [index, positive] of moments.entries()) {
        await scenario.write("POST", "personal/awareness-days/" + scenario.date + "/notes", {
            minuteOfDay: 540 + index * 60, themeId: generosity.id, positive, negative: "", todo: "", todoDone: false, isBest: false, isImprovement: false, nextTime: "",
        });
    }
    await page.reload();
    await book.openFromPDCA("從六時書決定");

    for (const moment of moments.slice(0, 3)) {
        await book.pick("今天最好的", moment).check();
    }
    await expect(book.pick("今天最好的", moments[3]), "A fourth pick waits until another one is released").toBeDisabled();

    await book.pick("今天最好的", moments[0]).uncheck();
    await book.pick("今天最好的", moments[3]).check();
    await book.close();

    await book.openFromPDCA("六時書");
    await book.replaceTheme("布施", "感恩");
    await expect(book.note(moments[0]).getByText("布施", { exact: true })).toBeVisible();
    await book.openNote(moments[3]);
    await book.dialog.getByLabel("種子").selectOption({ label: "感恩" });
    await book.saveDialog();

    await book.openNote(moments[1]);
    page.once("dialog", dialog => dialog.accept());
    await book.dialog.getByRole("button", { name: "刪除", exact: true }).click();
    await expect(book.note(moments[1])).toHaveCount(0);

    await page.reload();
    await book.openFromPDCA("六時書");
    await expect(book.note(moments[3]).getByText("感恩", { exact: true })).toBeVisible();
    await expect(book.note(moments[1])).toHaveCount(0);
    await book.close();

    await page.getByRole("button", { name: "歷史紀錄", exact: true }).click();
    await expect(page.getByRole("button", { name: scenario.date, exact: true }), "A day with only awareness notes is part of the history").toBeVisible();
});

test("Owner and assistant write in the same note without losing either text", async ({ page, scenario }) => {
    const book = new AwarenessPage(page);
    const token = await new SettingsPage(page).issueMultiSpaceToken("Evening companion", [], ["六時書", "新增及修改六時書"]);
    const assistant = await scenario.connectAssistant(token);
    await scenario.open();
    await book.captureByKeyboard("-急著打斷別人");

    const { date } = scenario;
    const { notes: [{ id: noteId, action: _action, ...expected }] } = await assistant.call("compass_awareness_day", { date });
    await book.openFromPDCA("六時書");
    await book.openNote("急著打斷別人");
    await book.dialog.getByLabel("＋ 善念").fill("後來有道歉");
    await assistant.call("compass_update_awareness_note", { date, noteId, expected, value: { ...expected, todo: "明早先聽兩分鐘" } });
    await book.saveDialog();

    await expect(book.note("急著打斷別人")).toContainText("後來有道歉");
    await expect(book.note("急著打斷別人"), "The assistant's addition is kept").toContainText("明早先聽兩分鐘");
});

test("Owner writes thoughts on a phone as soon as the day opens", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();

    const book = new AwarenessPage(page);

    await book.captureAtTop("羨慕朋友的成就", "－ 煩惱", "傳訊息恭喜他");
    await book.openFromHeading("看六時書");
    await expect(book.note("羨慕朋友的成就"), "A follow-up known right away is kept with the thought").toContainText("傳訊息恭喜他");
    await book.arrangeTodo("羨慕朋友的成就");
    await book.close();

    await book.captureWithMouse("替他高興", "＋ 善念");
    await book.openFromHeading("看六時書");
    await expect(book.note("替他高興"), "Writing also works from further down the page").toBeVisible();
    await book.close();

    await page.getByRole("button", { name: "後一天", exact: true }).click();
    await expect(page.locator(".compass-cell[data-center=true]").getByText("傳訊息恭喜他", { exact: true }), "The follow-up is in tomorrow's nine-grid").toBeVisible();
    await book.openFromHeading(/^前一天的決定/);
    await expect(book.dialog).toContainText("今天要做：傳訊息恭喜他");
});

test("Owner's line stays in place when the connection drops", async ({ page }) => {
    const book = new AwarenessPage(page);
    await page.route("**/awareness-days/*/notes", route => route.abort());

    await page.getByRole("button", { name: "＋ 記一筆", exact: true }).click();
    await book.dialog.getByRole("textbox").fill("想起老朋友");
    await page.keyboard.press("Enter");

    await expect(book.dialog.getByRole("alert")).toBeVisible();
    await expect(book.dialog.getByRole("textbox")).toHaveValue("想起老朋友");

    await page.unrouteAll();
    await page.keyboard.press("Enter");
    await expect(book.dialog).toHaveCount(0);
    await book.openFromPDCA("六時書");
    await expect(book.note("想起老朋友")).toBeVisible();
});
