import { ActionDetails } from "../../src/domain/ActionDetails.ts";
import { PlanningCalendar } from "../../src/domain/PlanningCalendar.ts";
import { expect, type Locator, type Page } from "@playwright/test";
import { LocalWorkspaceFixture } from "./LocalWorkspaceFixture.ts";
import { WorkStatus } from "../../src/shared/FocusContracts.ts";
import { Aggregate, Comparison, Completion, EvaluationPeriod } from "../../src/shared/ExecutionContracts.ts";
import { Scale } from "../../src/shared/PlanningContracts.ts";

export class LoginPage {
    static readonly sessionPath = ".auth/owner.json";
    private static readonly email = "owner@example.test";
    private static readonly password = "local-test-password-123";
    private static readonly setupToken = "local-test-initialization-token";

    constructor(private readonly page: Page) {}

    private async submitCredentials() {
        await this.page.locator("#email").fill(LoginPage.email);
        await this.page.locator("#password").fill(LoginPage.password);
        await this.page.locator("#sign-in").click();
        await expect(this.page.getByRole("heading", { name: "今日工作台" })).toBeVisible();
    }

    async initializeOwner() {
        await this.page.goto("/");
        await this.page.getByRole("button", { name: "首次使用？初始化帳號" }).click();
        await this.page.locator("#setup-token").fill(LoginPage.setupToken);
        await this.submitCredentials();
    }

    async signIn() {
        await this.page.goto("/");
        await this.submitCredentials();
    }

    async signOut() {
        await new SettingsPage(this.page).open("帳號");
        await this.page.getByRole("button", { name: "登出", exact: true }).click();
        await expect(this.page.locator("#sign-in")).toBeVisible();
    }
}

export class SpaceSwitcherPage {
    constructor(private readonly page: Page) {}

    private get group() {
        return this.page.getByRole("group", { name: "管理空間", exact: true });
    }

    async select(name: string) {
        const tab = this.group.getByRole("button", { name, exact: true });
        const other = this.group.getByRole("combobox", { name: "其他空間", exact: true });
        await expect.poll(async () => await tab.isVisible() || await other.getByRole("option", { name, exact: true }).count() > 0).toBe(true);

        if (await tab.isVisible()) {
            await tab.click();
        } else {
            await other.selectOption({ label: name });
        }

        await expect(tab).toHaveAttribute("aria-pressed", "true");
        await expect(this.page.locator("header.topbar").getByRole("group", { name: "管理空間" })).toHaveCount(0);
    }

    async verifyAllVisible(names: string[]) {
        await expect(this.group.getByRole("button")).toHaveCount(names.length);
        for (const name of names) {
            await expect(this.group.getByRole("button", { name, exact: true })).toBeVisible();
        }

        await expect(this.group.getByRole("combobox")).toHaveCount(0);
    }

    async verifyResponsive(names: string[], overflowName: string) {
        const viewport = this.page.viewportSize()!;
        await this.page.setViewportSize({ width: 1600, height: viewport.height });
        await this.verifyAllVisible(names);
        await this.select("企業");

        await this.page.setViewportSize({ width: 390, height: viewport.height });
        const other = this.group.getByRole("combobox", { name: "其他空間", exact: true });
        await expect(other, "Overflow appears only when available width is insufficient").toBeVisible();
        await expect(other.locator("option").filter({ hasText: overflowName })).toHaveCount(1);
        await expect(this.group.getByRole("button", { name: "企業", exact: true })).toHaveAttribute("aria-pressed", "true");
        await this.select(overflowName);
        await expect(this.group.getByRole("button", { name: overflowName, exact: true })).toHaveAttribute("aria-pressed", "true");

        await this.page.setViewportSize({ width: 1600, height: viewport.height });
        await this.verifyAllVisible(names);
        await expect(this.group.getByRole("button", { name: overflowName, exact: true })).toHaveAttribute("aria-pressed", "true");
        await this.select("企業");
        await this.page.setViewportSize(viewport);
    }
}

export class DailyPage {
    constructor(private readonly page: Page) {}

    async waitForDailySave() {
        await expect(this.page.getByRole("status", { name: "正在儲存" })).toBeHidden();
    }

    async verifyAutomaticReflection() {
        await expect(this.page.getByRole("button", { name: "儲存", exact: true }), "Automatic saving needs no toolbar button").toHaveCount(0);
        await expect(this.page.getByRole("button", { name: "儲存今日紀錄", exact: true }), "Automatic saving needs no bottom button").toHaveCount(0);
        const field = this.page.locator(".compass-cell textarea").first();
        const id = (await field.getAttribute("id"))!;
        const text = "深入記錄當日的想法與觀察。".repeat(1600);

        await field.fill(text);
        await expect(field, "A long reflection can be entered completely").toHaveValue(text);
        await this.waitForDailySave();
        await this.page.reload();
        await expect(this.page.locator("#" + id), "The complete reflection survives a reload").toHaveValue(text);

        await this.page.route("**/api/v1/personal/daily-entries/*", async route => {
            if (route.request().method() === "PUT") {
                await route.abort();
                return;
            }

            await route.continue();
        });
        const updated = text + "儲存失敗後保留的內容";
        await this.page.locator("#" + id).fill(updated);
        await expect(this.page.getByText(/儲存未完成/), "A failed save is visible").toBeVisible();
        await this.page.unrouteAll();
        await this.page.reload();
        await expect(this.page.locator("#" + id), "A failed save survives reloading the same tab").toHaveValue(updated);
        await this.waitForDailySave();

        await this.page.route("**/api/v1/personal/daily-entries/*", async route => {
            if (route.request().method() === "PUT") {
                await route.abort();
                return;
            }

            await route.continue();
        });
        await this.page.locator("#" + id).fill(updated + "重試內容");
        await expect(this.page.getByText(/儲存未完成/)).toBeVisible();
        await this.page.unrouteAll();
        await this.page.getByRole("button", { name: "重新嘗試" }).click();
        await this.waitForDailySave();
        await expect(this.page.getByRole("button", { name: "重新嘗試" })).toHaveCount(0);

        let releaseSave: () => void = () => {};
        const delayedSave = new Promise<void>(resolve => { releaseSave = resolve; });
        await this.page.route("**/api/v1/personal/daily-entries/*", async route => {
            if (route.request().method() === "PUT") {
                await delayedSave;
            }

            await route.continue();
        });
        const requested = this.page.waitForRequest(request => request.method() === "PUT" && request.url().includes("/personal/daily-entries/"));
        await this.page.locator("#" + id).fill(updated + "第一段");
        await requested;
        await expect(this.page.getByRole("status", { name: "正在儲存" }), "Saving shows a bottom progress indicator").toBeVisible();
        await this.page.locator("#" + id).fill(updated + "第一段與後續輸入");
        await this.page.unrouteAll({ behavior: "ignoreErrors" });
        releaseSave();
        await this.waitForDailySave();
        await this.page.reload();
        await expect(this.page.locator("#" + id), "Edits made during a save remain intact").toHaveValue(updated + "第一段與後續輸入");
        await this.waitForDailySave();
    }

    async verifyWorkdayNavigation() {
        const date = this.page.locator("#entry-date");
        const originalDate = await date.inputValue();
        const previous = this.page.getByRole("button", { name: "前一天", exact: true });
        const next = this.page.getByRole("button", { name: "後一天", exact: true });
        const today = this.page.getByRole("button", { name: "回到今日", exact: true });
        const reflection = this.page.locator("#pdca-3");

        await date.fill("2024-02-29");
        await expect(reflection).toBeVisible();
        await reflection.fill("Review the leap day results");
        await this.waitForDailySave();
        await next.click();
        await expect(date).toHaveValue("2024-03-01");
        await reflection.fill("Historical reflection");
        await this.waitForDailySave();
        await previous.click();
        await expect(date).toHaveValue("2024-02-29");
        await expect(reflection).toHaveValue("Review the leap day results");
        await next.click();
        await expect(reflection).toHaveValue("Historical reflection");
        await today.click();
        await expect(date).toHaveValue(originalDate);
    }

    /** A thought written directly in a compass cell. */
    reflection(position: number) {
        return this.page.locator(".compass-cell").nth(position).locator("textarea");
    }

    /** The server stores the next save, but the browser never receives the answer. */
    async loseNextSaveResponse() {
        let lost: () => void = () => {};
        const finished = new Promise<void>(resolve => { lost = resolve; });
        await this.page.route("**/api/v1/personal/daily-entries/*", async route => {
            if (route.request().method() !== "PUT") {
                await route.continue();
                return;
            }

            await route.fetch();
            await route.abort();
            lost();
        });

        return async () => {
            await finished;
            await expect(this.page.getByText(/儲存未完成/)).toBeVisible();
            await this.page.unrouteAll();
        };
    }

    /** A daily section that is folded away while it is empty. */
    section(title: string) {
        return this.page.locator(".folded-section").filter({ has: this.page.getByRole("heading", { name: title, exact: true }) });
    }

    async openSection(title: string) {
        const section = this.section(title);
        await expect(section).toBeVisible();
        if (await section.getAttribute("open") === null) {
            await section.getByRole("heading", { name: title, exact: true }).click();
        }

        await expect(section).toHaveAttribute("open");
    }

    async writeJournal(text: string) {
        await this.openSection("今日目標與自由筆記");
        await this.page.locator("#journal").fill(text);
    }

    async record(journal: string, success: string) {
        await this.writeJournal(journal);
        await this.page.locator("#success").fill(success);
        await this.waitForDailySave();
    }

    async verifyPersonalDaily(date: string, origin: string) {
        const path = "/api/v1/personal/daily-entries/" + date;
        const response = await this.page.request.get(path);
        expect(response.status(), "Owner can open a single personal day").toBe(200);
        const day = await response.json();
        const value = { ...day.value, weather: "晴朗", mood: "好", water: 3, exercise: true, wishReview: true, success: "Completed a walk" };
        const save = await this.page.request.put(path, { headers: { Origin: origin }, data: { expectedRevision: day.revision, value, resolveMigration: false } });
        expect(save.status(), "Owner can save shared daily status").toBe(200);
        const saved = await save.json();

        expect(saved.value, "Shared fields persist in one date record").toEqual(value);
        expect(await (await this.page.request.get(path)).json()).toEqual(saved);
        const stale = await this.page.request.put(path, { headers: { Origin: origin }, data: { expectedRevision: day.revision, value: { ...value, water: 1 }, resolveMigration: false } });
        expect(stale.status(), "A stale browser cannot overwrite newer personal data").toBe(409);
        expect(await (await this.page.request.get(path)).json(), "Rejected write leaves the day unchanged").toEqual(saved);
    }

    async verifyRetiredDailyWrite(date: string, origin: string, spaceId: number) {
        const path = "/api/v1/spaces/" + spaceId + "/daily-entries/" + date;
        const original = await (await this.page.request.get(path)).json();
        const shared = await (await this.page.request.get("/api/v1/personal/daily-entries/" + date)).json();

        const response = await this.page.request.put(path, { headers: { Origin: origin }, data: { ...original, weather: "Obsolete weather", success: "Obsolete success" } });
        expect(response.status(), "The retired full space-day write must not create a second shared record").toBe(404);
        expect(await (await this.page.request.get(path)).json()).toEqual(original);
        expect(await (await this.page.request.get("/api/v1/personal/daily-entries/" + date)).json()).toEqual(shared);
    }

    async verifyPersonalTimePlan(date: string, origin: string, personalId: number, businessId: number) {
        const path = "/api/v1/personal/time-blocks/" + date;
        const entries = [
            { spaceId: personalId, title: "Personal reading", startMinute: 540, durationMinutes: 30, objectiveId: null, executionId: null },
            { spaceId: businessId, title: "Business meeting", startMinute: 570, durationMinutes: 30, objectiveId: null, executionId: null },
            { spaceId: null, title: "Lunch", startMinute: 720, durationMinutes: 60, objectiveId: null, executionId: null },
        ];
        const blocks: { id: number; spaceId: number | null; startMinute: number }[] = [];
        for (const entry of entries) {
            const response = await this.page.request.post(path, { headers: { Origin: origin }, data: entry });
            expect(response.status(), "Owner can plan across spaces and without a space").toBe(201);
            blocks.push(await response.json());
        }

        expect(await (await this.page.request.get(path)).json(), "All three activities appear on the same timeline").toEqual(blocks);
        const moved = await this.page.request.put(path + "/" + blocks[0].id, { headers: { Origin: origin }, data: { ...entries[0], startMinute: 600 } });
        expect(moved.status(), "A personal schedule block can be moved").toBe(200);
        expect(await moved.json()).toMatchObject({ id: blocks[0].id, spaceId: personalId, startMinute: 600 });
        const comparison = await this.page.request.get("/api/v1/personal/daily-comparison/" + date);
        expect(comparison.status(), "Personal P/D comparison uses the unified schedule").toBe(200);
        expect((await comparison.json()).groups.flatMap((group: { blocks: { id: number }[] }) => group.blocks.map(block => block.id)).sort(), "All planned blocks appear once").toEqual(blocks.map(block => block.id).sort());

        const business = await (await this.page.request.get("/api/v1/spaces/" + businessId + "/time-blocks/" + date)).json();
        expect(business.map((block: { id: number }) => block.id), "Legacy space view must not expose other spaces or personal blocks").toEqual([blocks[1].id]);
    }

    async verifySectionOrder() {
        const sections = ["方向羅盤", "★ 今日核心目標", "今日目標與自由筆記", "其他今日安排與記錄", "每日 PDCA", "成功日記"];
        await expect(this.page.getByRole("heading", { name: "★ 今日核心目標", exact: true })).toBeVisible();
        await expect(this.page.locator("h2").filter({ hasText: /^(方向羅盤|★ 今日核心目標|今日目標與自由筆記|其他今日安排與記錄|每日 PDCA|成功日記)$/ })).toHaveText(sections);

        await expect(this.page.locator("#points"), "Success points are no longer an input").toHaveCount(0);
        await expect(this.page.locator("#success"), "Success journal remains editable").toBeEditable();
    }

    async verifySearchableCompassReference(title: string) {
        const cell = this.page.locator(".compass-cell").last();
        await cell.getByRole("button", { name: "＋ 新增目標／行動" }).click();
        const dialog = this.page.getByRole("dialog");
        await dialog.getByRole("button", { name: "已有目標", exact: true }).click();
        const search = dialog.getByRole("combobox", { name: "選擇目標", exact: true });
        await search.fill("no such goal");
        await expect(dialog.getByText("找不到符合的選項")).toBeVisible();
        await search.fill(title.slice(0, 10));
        await dialog.getByRole("option", { name: new RegExp(title) }).click();
        await dialog.getByRole("button", { name: "新增", exact: true }).click();
        await expect(cell.locator(".compass-task-body").getByText(title, { exact: true })).toBeVisible();

        const date = await this.page.locator("#entry-date").inputValue();
        const spaces = await (await this.page.request.get("/api/v1/spaces")).json();
        const space = spaces.find((item: { name: string }) => item.name === "企業");
        const root = "/api/v1/spaces/" + space.id;
        const plan = await (await this.page.request.get(root + "/objectives")).json();
        const goal = plan.goals.find((item: { title: string }) => item.title === title);
        const recordsPath = root + "/execution-records?from=" + date + "&to=" + date;
        const records = await (await this.page.request.get(recordsPath)).json();
        const action = records.find((record: { directObjectiveId?: number }) => record.directObjectiveId === goal.id);

        expect(action, "Selecting a formal goal creates an editable action immediately").toBeDefined();
        expect(action.title).toBe("執行" + title);
        expect(action.effortMinutes).toBeNull();
        expect(action.completion).toBeNull();

        const links = await (await this.page.request.get(root + "/compass-goals?date=" + date)).json();
        const link = links.find((item: { objectiveId: number }) => item.objectiveId === goal.id);
        const headers = { Origin: new URL(this.page.url()).origin };

        const repeated = await this.page.request.post(root + "/compass-goals", { headers, data: { date, itemId: link.itemId, objectiveId: goal.id } });
        expect(repeated.ok()).toBe(true);
        const saved = await (await this.page.request.get(recordsPath)).json();
        expect(saved.filter((record: { directObjectiveId?: number }) => record.directObjectiveId === goal.id).map((record: { id: number }) => record.id), "Retry reuses the same action").toEqual([action.id]);

        const updated = await this.page.request.put(root + "/execution-records/" + action.id, { headers, data: { ...action, title: "Renamed direct action", effortMinutes: 188 } });
        expect(updated.ok()).toBe(true);

        const afterUpdateLinks = await (await this.page.request.get(root + "/compass-goals?date=" + date)).json();
        expect(afterUpdateLinks.find((item: { objectiveId: number }) => item.objectiveId === goal.id).id, "Editing an action preserves the compass link ID").toBe(link.id);

        const timePath = root + "/time-blocks/" + date;
        const block = await this.page.request.post(timePath, { headers, data: { title, startMinute: 750, durationMinutes: 150, objectiveId: goal.id, executionId: null } });
        expect(block.ok()).toBe(true);
        const secondBlock = await this.page.request.post(timePath, { headers, data: { title, startMinute: 900, durationMinutes: 15, objectiveId: goal.id, executionId: action.id } });
        expect(secondBlock.ok()).toBe(true);

        const comparison = await (await this.page.request.get(root + "/daily-comparison/" + date)).json();
        const group = comparison.groups.find((item: { evidence: { id: number }[] }) => item.evidence.some(event => event.id === action.id));
        expect(group.actualMinutes).toBe(188);
        expect(group.plannedMinutes).toBe(165);
        expect(group.gapMinutes).toBe(23);
        expect(group.evidence.filter((event: { id: number }) => event.id === action.id)).toHaveLength(1);

        for (const response of [block, secondBlock]) {
            const savedBlock = await response.json();
            expect((await this.page.request.delete(timePath + "/" + savedBlock.id, { headers })).ok()).toBe(true);
        }

        await this.page.reload();
        await new SpaceSwitcherPage(this.page).select("企業");
        await expect(cell.locator(".compass-task-body").getByText("Renamed direct action", { exact: true })).toBeVisible();
        await expect(cell.locator(".compass-task-body").getByText(title, { exact: true })).toBeVisible();
    }

    async verifyWeeklyDirectActions(spaceId: number) {
        const root = "/api/v1/spaces/" + spaceId;
        const headers = { Origin: new URL(this.page.url()).origin };
        const plan = await (await this.page.request.get(root + "/planning-draft")).json();
        const allocation = await this.page.request.post(root + "/objectives", { headers });
        expect(allocation.ok()).toBe(true);
        const { id } = await allocation.json();

        const goal = { id, title: "Exercise three times weekly", description: "", dimensionId: null, parentId: null,
            scale: Scale.Week, period: "2024-02-26", deadline: null, labelIds: [], position: plan.goals.length,
            targets: [{ metricId: null, aggregate: Aggregate.Count, period: EvaluationPeriod.Week, comparison: Comparison.AtLeast,
                threshold: 3, upper: null, from: null, to: null }] };
        const publication = await this.page.request.post(root + "/planning-publications", { headers, data: {
            revision: plan.revision, goals: [...plan.goals, goal], collectionFields: plan.collectionFields,
        } });
        expect(publication.ok()).toBe(true);

        const ids: number[] = [];
        for (const [index, date] of ["2024-02-27", "2024-02-28", "2024-02-29"].entries()) {
            const response = await this.page.request.put(root + "/objectives/" + id + "/daily-action/" + date, { headers });
            expect(response.ok()).toBe(true);
            const action = await response.json();
            ids.push(action.id);
            expect(action.directObjectiveId).toBe(id);
            expect(action.effortMinutes).toBeNull();

            const result = await this.page.request.put(root + "/execution-records/" + action.id, { headers, data: { ...action, completion: Completion.Done, effortMinutes: 30 } });
            expect(result.ok()).toBe(true);

            const achievement = await (await this.page.request.get(root + "/objectives/" + id + "/achievement?date=" + date)).json();
            expect(achievement[0].actual, "Each distinct exercise event counts exactly once").toBe(index + 1);
            if (index < 2) {
                const choices = await (await this.page.request.get(root + "/goal-choices?date=" + date)).json();
                expect(choices.ids, "A single exercise does not complete the weekly goal").toContain(id);
            }
        }

        expect(new Set(ids).size).toBe(3);
        const latest = await (await this.page.request.get(root + "/planning-draft")).json();
        const removed = await this.page.request.post(root + "/planning-publications", { headers, data: {
            revision: latest.revision, goals: latest.goals.filter((item: { id: number }) => item.id !== id), collectionFields: latest.collectionFields,
        } });
        expect(removed.ok()).toBe(true);
    }

    async verifySearchableExistingRecord(title: string) {
        const cell = this.page.locator(".compass-cell").nth(1);
        await cell.getByRole("button", { name: "＋ 新增目標／行動" }).click();
        const dialog = this.page.getByRole("dialog");
        await dialog.getByRole("button", { name: "已有記錄", exact: true }).click();
        await dialog.getByRole("combobox", { name: "選擇今日記錄", exact: true }).fill(title.slice(0, 10));
        await dialog.getByRole("option", { name: title, exact: true }).click();
        await expect(dialog.getByText(title, { exact: true })).toBeVisible();
        await dialog.getByRole("button", { name: "取消", exact: true }).click();
    }

    async verifyCleanDailyView(date: string, spaceId: number, journal: string) {
        await new LocalWorkspaceFixture(this.page.request).addDailySource(date, spaceId);
        const response = await this.page.request.get("/api/v1/personal/daily-entries/" + date);
        expect(response.ok()).toBe(true);
        const state = await response.json();
        expect(state.sources).toHaveLength(1);
        expect(state.conflictFields).toEqual([]);

        await this.page.reload();
        await expect(this.page.locator("#journal")).toHaveValue(journal);
        await expect(this.page.getByText(/改版前的每日資料來源/)).toHaveCount(0);
        await expect(this.page.getByRole("heading", { name: "確認每日紀錄", exact: true })).toHaveCount(0);
    }

    async verifySearchableGoalPicker(title: string) {
        await this.openSection("其他今日安排與記錄");
        await this.page.locator(".space-execution-list").filter({ has: this.page.getByRole("heading", { name: "企業", exact: true }) }).getByRole("button", { name: "＋ 新增執行記錄" }).click();
        const dialog = this.page.getByRole("dialog");
        const search = dialog.getByRole("combobox", { name: "關聯目標（可多選）" });
        await search.fill("no such goal");
        await expect(dialog.getByText("找不到符合的選項")).toBeVisible();
        await search.fill(title.slice(0, 10));
        await dialog.getByRole("option", { name: title, exact: true }).click();
        await expect(dialog.getByText(title, { exact: true })).toBeVisible();
        await dialog.getByRole("heading", { name: "執行記錄", exact: true }).click();
        await expect(dialog.getByRole("listbox")).toHaveCount(0);
        await dialog.getByRole("button", { name: "取消", exact: true }).click();
    }

    private compassTask(title: string) {
        return this.page.locator(".compass-task").filter({ has: this.page.getByText(title, { exact: true }) });
    }

    private async expandLabels(dialog: Locator) {
        await dialog.getByRole("button", { name: /^(＋ 選擇|修改)標籤$/ }).click();
    }

    async verifyActionLabel(title: string, label: string) {
        await expect(this.compassTask(title).getByText(label, { exact: true }), "The action shows its label in the compass").toBeVisible();
    }

    async relabelAction(title: string, previous: string, next: string) {
        const task = this.compassTask(title);
        await task.getByRole("button", { name: "編輯 " + title, exact: true }).click();
        const dialog = this.page.getByRole("dialog");
        await this.expandLabels(dialog);
        await dialog.getByRole("checkbox", { name: previous, exact: true }).uncheck();
        await dialog.getByRole("checkbox", { name: next, exact: true }).check();
        await dialog.getByRole("button", { name: "儲存", exact: true }).click();

        await this.verifyActionLabel(title, next);
        await expect(task.getByText(previous, { exact: true }), "The replaced label is gone").toHaveCount(0);
    }

    async verifyCompactLabels(title: string, chosenLabel: string, lastLabel: string) {
        await this.compassTask(title).getByRole("button", { name: "編輯 " + title, exact: true }).click();
        const dialog = this.page.getByRole("dialog");
        const picker = dialog.getByRole("group", { name: "標籤", exact: true });
        const labels = picker.locator("label");
        await expect(picker.getByText(chosenLabel, { exact: true }), "The chosen label is visible right away").toBeVisible();
        await expect(labels, "The other labels stay folded").toHaveCount(0);

        await this.expandLabels(dialog);
        await expect(labels.filter({ hasText: lastLabel })).toBeVisible();

        const boxes = await labels.evaluateAll(items => items.map(item => ({ top: item.getBoundingClientRect().top, height: item.getBoundingClientRect().height })));
        const rows = [...new Set(boxes.map(box => box.top))];
        expect(rows.length, "The labels wrap onto a second row").toBeGreaterThan(1);
        expect(rows[1] - rows[0] - boxes[0].height, "Wrapped rows sit close together").toBeLessThanOrEqual(4);

        await picker.getByRole("button", { name: "收合標籤", exact: true }).click();
        await expect(labels).toHaveCount(0);
        await dialog.getByRole("button", { name: "取消", exact: true }).click();
    }

    async verifyImmediateReopen(title: string, note: string) {
        const edit = this.compassTask(title).getByRole("button", { name: "編輯 " + title, exact: true });
        const dialog = this.page.getByRole("dialog");
        const field = dialog.getByRole("textbox", { name: "備註（選填）", exact: true });
        await edit.click();
        await field.fill(note);

        let releaseRefresh: () => void = () => {};
        const delayedRefresh = new Promise<void>(resolve => { releaseRefresh = resolve; });
        await this.page.route("**/execution-records?*", async route => {
            await delayedRefresh;
            await route.continue();
        });
        await dialog.getByRole("button", { name: "儲存", exact: true }).click();
        await expect(dialog).toHaveCount(0);

        await edit.click();
        await expect(field, "Reopening before the refresh finishes shows the saved note").toHaveValue(note);
        await dialog.getByRole("button", { name: "取消", exact: true }).click();
        await this.page.unrouteAll({ behavior: "ignoreErrors" });
        releaseRefresh();
    }

    async openAction(title: string) {
        await this.compassTask(title).getByRole("button", { name: "編輯 " + title, exact: true }).click();
        return this.page.getByRole("dialog");
    }

    async tickAction(title: string) {
        const checkbox = this.compassTask(title).getByRole("checkbox", { name: "完成 " + title, exact: true });
        await checkbox.click();
        await expect(checkbox).toBeChecked();
    }

    async addAction(title: string, note: string, label: string) {
        await this.page.locator(".compass-cell").first().getByRole("button", { name: "＋ 新增目標／行動" }).click();
        const dialog = this.page.getByRole("dialog");
        await dialog.getByPlaceholder("例如：看一下黃金走勢").fill(title);
        await expect(dialog.getByText(/儲存後直接在九宮格打勾/), "The action form contains only current input guidance").toHaveCount(0);

        const field = dialog.getByRole("textbox", { name: "備註（選填）", exact: true });
        await field.fill(note);
        expect((await field.boundingBox())!.height, "The action note has a compact initial height").toBeLessThan(90);
        await this.expandLabels(dialog);
        await dialog.getByRole("checkbox", { name: label, exact: true }).check();
        await dialog.getByRole("button", { name: "新增", exact: true }).click();
        await expect(this.page.locator(".compass-task-body").getByText(title, { exact: true }), "New action appears in the compass").toBeVisible();
    }

    async verifyCompassAppearance() {
        const cells = this.page.locator(".compass-cell");
        await expect(cells).toHaveCount(9);
        const colors = await cells.evaluateAll(items => items.map(item => getComputedStyle(item).borderTopColor));

        expect(new Set(colors).size, "Compass cells use distinct theme accent colors").toBe(4);
        expect(colors[4], "The center has a distinct highlight").not.toBe(colors[1]);
        const backgrounds = await cells.evaluateAll(items => items.map(item => getComputedStyle(item).backgroundColor));
        expect(new Set(backgrounds).size, "The palette is visible in the card surfaces").toBe(4);

        await this.verifyExpandedReflection();
        if (await this.page.getByRole("button", { name: "個人", exact: true }).getAttribute("aria-pressed") === "true") {
            await this.verifyActiveGoalChoices();
            await this.verifyMoodNote();
        }
    }

    private async verifyMoodNote() {
        const status = this.page.getByRole("group", { name: "心情", exact: true });
        const note = status.getByRole("button", { name: "心情筆記", exact: true });
        await note.click();
        const editor = this.page.getByRole("dialog", { name: "心情筆記", exact: true });
        const text = "今天心情低落，散步之後好了一點。";
        await editor.getByRole("textbox").fill(text);
        await editor.getByRole("button", { name: "完成編輯", exact: true }).click();

        await expect(note).toBeFocused();
        await this.waitForDailySave();

        await this.page.reload();
        await note.click();
        await expect(editor.getByRole("textbox")).toHaveValue(text);
        await editor.press("Escape");
    }

    private async verifyActiveGoalChoices() {
        const date = await this.page.locator("#entry-date").inputValue();
        const spaces = await (await this.page.request.get("/api/v1/spaces")).json();
        const space = spaces.find((item: { name: string }) => item.name === "個人");
        const root = "/api/v1/spaces/" + space.id;
        const headers = { Origin: new URL(this.page.url()).origin };

        const labelResponse = await this.page.request.post(root + "/labels", { headers, data: { name: "Picker regression label", color: "#336699" } });
        expect(labelResponse.ok()).toBe(true);
        const label = await labelResponse.json();

        const create = async (title: string) => {
            const response = await this.page.request.post(root + "/daily-objectives", { headers, data: { title, date, dimensionId: null, parentId: null, labelIds: [label.id] } });
            expect(response.ok()).toBe(true);
            return response.json();
        };

        const removed = await create("Picker removed objective");
        const completed = await create("Picker completed objective");
        const active = await create("Picker active objective");
        const checked = await create("Picker checked objective");

        const work = await this.page.request.put(root + "/objectives/" + completed.id + "/work-state", { headers, data: { status: WorkStatus.Completed, note: "Finished" } });
        expect(work.ok()).toBe(true);

        const previous = new Date(date + "T00:00:00Z");
        previous.setUTCDate(previous.getUTCDate() - 1);
        const previousDate = previous.toISOString().slice(0, 10);
        const check = await this.page.request.post(root + "/execution-records", { headers, data: {
            date: previousDate, title: checked.title, content: "", completion: Completion.Done, checklist: true, objectiveIds: [checked.id], measurements: [], compassItemIds: [],
        } });
        expect(check.ok(), "A previously checked goal is saved").toBe(true);

        const child = await this.page.request.post(root + "/execution-records", { headers, data: {
            date, title: "Finish one related action", content: "", completion: Completion.Done, checklist: true, objectiveIds: [active.id], measurements: [], compassItemIds: [],
        } });
        expect(child.ok(), "A completed related action is saved").toBe(true);

        const draft = await (await this.page.request.get(root + "/planning-draft")).json();
        const removal = await this.page.request.put(root + "/planning-draft", { headers, data: { revision: draft.revision, goals: draft.goals.filter((goal: { id: number }) => goal.id !== removed.id), collectionFields: draft.collectionFields } });
        expect(removal.ok()).toBe(true);
        await this.page.reload();

        const cell = this.page.locator(".compass-cell").first();
        await cell.getByRole("button", { name: "＋ 新增目標／行動" }).click();
        const picker = this.page.getByRole("dialog");
        await picker.getByRole("button", { name: "已有目標", exact: true }).click();
        const search = picker.getByRole("combobox", { name: "選擇目標", exact: true });
        await search.fill("Picker");
        await expect(picker.getByRole("option", { name: /Picker removed objective|Picker completed objective|Picker checked objective/ }), "Removed and completed goals are absent from new choices").toHaveCount(0);
        await expect(picker.getByText(/草稿中移除的目標已從新增選單隱藏/), "The picker omits internal draft publication explanations").toHaveCount(0);
        await expect(picker.getByRole("option", { name: /Picker active objective.*Picker regression label/ }), "A goal with a completed child action remains available and shows its label").toBeVisible();
        await search.fill("Picker regression label");

        await expect(picker.getByRole("option", { name: /Picker active objective/ })).toBeVisible();
        await picker.getByRole("button", { name: "取消", exact: true }).click();

        const latest = await (await this.page.request.get(root + "/planning-draft")).json();
        const ids = [removed.id, completed.id, active.id, checked.id];
        const publication = await this.page.request.post(root + "/planning-publications", { headers, data: { revision: latest.revision, goals: latest.goals.filter((goal: { id: number }) => !ids.includes(goal.id)), collectionFields: latest.collectionFields } });
        expect(publication.ok(), "Publishing the removal succeeds").toBe(true);
        const published = await (await this.page.request.get(root + "/objectives")).json();
        expect(published.goals.filter((goal: { id: number }) => ids.includes(goal.id)), "Removed goals are absent from the current formal plan").toHaveLength(0);

        const records = await Promise.all([check.json(), child.json()]);
        for (const record of records) {
            const response = await this.page.request.delete(root + "/execution-records/" + record.id, { headers });
            expect(response.ok(), "Clean up the isolated scenario's execution record").toBe(true);
        }
        await this.page.reload();
    }

    async verifyExpandedReflection() {
        const space = (await this.page.getByRole("group", { name: "管理空間", exact: true }).locator("button[aria-pressed=\"true\"]").getAttribute("title"))!;
        const field = this.page.locator(".compass-cell").first().locator("textarea");
        const id = (await field.getAttribute("id"))!;
        const label = (await this.page.locator("label[for='" + id + "']").innerText()).trim();
        const opener = this.page.locator(".compass-cell").first().getByRole("button", { name: "展開編輯：" + label, exact: true });
        await field.fill("Inline reflection");
        const before = (await field.boundingBox())!.height;

        await opener.click();
        const dialog = this.page.getByRole("dialog", { name: label + " · 完整編輯" });
        const editor = dialog.getByRole("textbox");
        await expect(editor).toHaveValue("Inline reflection");
        expect(before).toBeGreaterThanOrEqual(116);
        expect((await editor.boundingBox())!.height).toBeGreaterThan(before);
        const text = "完整反思與語音輸入。\n" + "Long reflection with observations and next steps.\n".repeat(30);
        await editor.fill(text);
        await dialog.getByRole("button", { name: "完成編輯", exact: true }).click();
        await expect(dialog).toHaveCount(0);
        await expect(opener).toBeFocused();
        await expect(field).toHaveValue(text);
        expect((await field.boundingBox())!.height).toBe(before);

        const viewport = this.page.viewportSize()!;
        await this.page.setViewportSize({ width: 390, height: 844 });
        try {
            await opener.click();
            await expect(editor).toHaveValue(text);
            const bounds = (await dialog.boundingBox())!;
            expect(bounds.x).toBeGreaterThanOrEqual(0);
            expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
            await editor.fill(text + "手機補充");
            await dialog.press("Escape");
            await expect(dialog).toHaveCount(0);
            await expect(opener).toBeFocused();
            await expect(field).toHaveValue(text + "手機補充");
        } finally {
            await this.page.setViewportSize(viewport);
        }

        await this.waitForDailySave();
        await this.page.reload();
        await new SpaceSwitcherPage(this.page).select(space);
        await expect(this.page.locator("#" + id)).toHaveValue(text + "手機補充");
    }

    async verifyCompactExecution(title: string, initialNote: string) {
        const task = this.compassTask(title);
        const cell = this.page.locator(".compass-cell").filter({ has: task });
        const note = "Detailed execution notes with multiple observations. ".repeat(28).trim();
        const before = (await cell.boundingBox())!.height;

        const editAction = task.getByRole("button", { name: "編輯 " + title, exact: true });
        await editAction.click();
        const quickEditor = this.page.getByRole("dialog");
        const field = quickEditor.getByRole("textbox", { name: "備註（選填）", exact: true });
        await expect(field, "Notes entered when creating an action are available in its quick editor").toHaveValue(initialNote);
        const updatedNote = initialNote + "\nFollow up with the client";
        await field.fill(updatedNote);
        await quickEditor.getByRole("button", { name: "儲存", exact: true }).click();
        await expect(quickEditor).toHaveCount(0);

        const date = await this.page.locator("#entry-date").inputValue();
        const spaces = await (await this.page.request.get("/api/v1/spaces")).json();
        const space = spaces.find((item: { name: string }) => item.name === "企業");
        const root = "/api/v1/spaces/" + space.id + "/execution-records";
        const path = root + "?from=" + date + "&to=" + date;
        const records = await (await this.page.request.get(path)).json();
        const action = records.find((item: { title: string }) => item.title === title);
        expect(action.content, "Quick editing persists the shared record content").toBe(updatedNote);

        const stale = await this.page.request.put(root + "/" + action.id + "/work-state", { headers: { Origin: new URL(this.page.url()).origin }, data: {
            expected: { ...ActionDetails.of(action), content: initialNote }, value: { ...ActionDetails.of(action), status: WorkStatus.Completed, content: "Stale note" },
        } });
        expect(stale.status(), "A stale note edit is rejected before changing work status").toBe(409);
        const persisted = (await (await this.page.request.get(path)).json()).find((item: { id: number }) => item.id === action.id);
        expect(persisted, "Failed updates preserve both the note and completion").toEqual(action);

        await editAction.click();
        await quickEditor.getByRole("button", { name: "執行結果與數值 ↗" }).click();
        const editor = this.page.getByRole("dialog");
        await expect(editor.getByLabel("執行結果／備註"), "The detailed editor uses the same note").toHaveValue(updatedNote);
        await editor.getByLabel("執行結果／備註").fill(note);
        await editor.getByRole("button", { name: "儲存執行記錄" }).click();
        await expect(editor).toHaveCount(0);

        const detail = task.getByRole("button", { name: "查看執行記錄：" + title, exact: true });
        await expect(detail).toBeVisible();
        await expect(cell.getByText(note, { exact: true })).toHaveCount(0);
        expect((await cell.boundingBox())!.height, "Long notes must not expand the compass row").toBeLessThan(before + 60);
        await detail.focus();
        await detail.press("Enter");
        const preview = this.page.getByRole("dialog");
        await expect(preview.getByText(note, { exact: true })).toBeVisible();
        await preview.getByRole("button", { name: "關閉", exact: true }).click();
        await expect(detail).toBeFocused();
        const completion = task.getByRole("checkbox", { name: "完成 " + title });
        await completion.click();
        await expect(completion).toBeChecked();
        await expect(task.getByText("已完成", { exact: true })).toBeVisible();
        await expect(detail).toBeVisible();
        await detail.click();
        await expect(this.page.getByRole("dialog").getByText(note, { exact: true })).toBeVisible();
        await this.page.getByRole("dialog").press("Escape");
        await expect(detail).toBeFocused();
        await completion.click();
        await expect(completion).not.toBeChecked();

        const viewport = this.page.viewportSize()!;
        await this.page.setViewportSize({ width: 390, height: viewport.height });
        try {
            await detail.click();
            const mobile = this.page.getByRole("dialog");
            await expect(mobile.getByText(note, { exact: true })).toBeVisible();
            const bounds = (await mobile.boundingBox())!;
            expect(bounds.x).toBeGreaterThanOrEqual(0);
            expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
            await mobile.getByRole("button", { name: "關閉", exact: true }).click();
        } finally {
            await this.page.setViewportSize(viewport);
        }
    }

    async createLabeledDailyGoal(title: string, labelName: string) {
        await this.page.locator(".compass-cell").first().getByRole("button", { name: "＋ 新增目標／行動" }).click();
        await this.page.getByRole("button", { name: "新增日目標", exact: true }).click();
        await this.page.getByPlaceholder("例如：看一下黃金走勢").fill(title);

        await this.expandLabels(this.page.getByRole("dialog"));
        const label = this.page.getByRole("checkbox", { name: labelName, exact: true });
        await expect(label, "Quick daily goal editor offers the space label").toBeVisible();
        await label.check();

        await this.page.getByRole("button", { name: "新增", exact: true }).click();
        await expect(this.page.locator(".compass-task-body").getByText(title, { exact: true })).toBeVisible();
    }

    async selectAndClearCore(title: string) {
        const task = this.compassTask(title);
        const star = task.locator(".task-star");

        await star.click();
        await expect(star, "Selected objective is marked as today's core").toHaveAttribute("aria-pressed", "true");

        await this.page.getByRole("button", { name: "調整今日安排", exact: true }).click();
        await this.page.getByLabel("下一次檢查（台北時間）").fill(new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 16));
        await this.page.getByRole("button", { name: "確認今日安排", exact: true }).click();
        await expect(this.page.locator("#focus-next-checkpoint")).not.toHaveText("未安排");

        await expect(star, "A selected core objective can be cleared by clicking its star again").toBeEnabled();
        await star.click();
        await expect(star, "Clearing the core removes the selected star").toHaveAttribute("aria-pressed", "false");
    }

    async verify(journal: string, success: string) {
        await expect(this.page.locator("#journal")).toHaveValue(journal);
        await expect(this.page.locator("#success")).toHaveValue(success);
    }
}

export class PlanningPage {
    constructor(private readonly page: Page) {}

    async open() {
        await this.page.getByRole("button", { name: "目標規劃", exact: true }).click();
        await expect(this.page.locator(".planning-column").first()).toBeVisible();
    }

    async createGoal(title: string) {
        await this.page.locator(".planning-column").first().getByRole("button", { name: "＋ 新增目標" }).click();
        await this.page.locator("#goal-title").fill(title);

        await this.page.getByRole("button", { name: "＋ 新增面向", exact: true }).click();
        await this.page.getByLabel("新面向名稱").fill("Service validation");
        await this.page.getByRole("button", { name: "建立面向", exact: true }).click();
        await expect(this.page.locator("#goal-dimension").locator("option:checked")).toHaveText("Service validation");

        await this.page.getByText("自訂欄位集合", { exact: true }).click();
        await this.page.getByRole("combobox", { name: "套用欄位集合", exact: true }).selectOption({ label: "工作必要性評估" });
        await this.page.getByRole("button", { name: "套用集合", exact: true }).click();
        await expect(this.page.getByText("現在做的必要性與延後成本", { exact: true })).toBeVisible();

        await this.page.getByRole("button", { name: "確認修改" }).click();
        await expect(this.page.locator(".goal-card").filter({ hasText: title })).toBeVisible();
    }

    private goalCard(title: string) {
        return this.page.locator(".goal-card").filter({ has: this.page.getByRole("heading", { name: title, exact: true }) });
    }

    private async showDailyGoals() {
        await this.page.getByRole("button", { name: "日", exact: true }).click();
    }

    private async openEditor(title: string) {
        const edit = this.goalCard(title).getByRole("button", { name: "編輯", exact: true });

        await expect(edit.locator("svg"), "Edit uses a pencil icon").toBeVisible();
        await edit.click();

        const dialog = this.page.getByRole("dialog", { name: "編輯目標", exact: true });
        await expect(dialog, "Goal editor appears in the current viewport").toBeInViewport({ timeout: 2500 });
        await expect(dialog.locator("#goal-title"), "Existing goal is loaded").toHaveValue(title);
        return dialog;
    }

    async verifyEditorDialog(title: string) {
        const dialog = await this.openEditor(title);
        await dialog.locator("#goal-title").fill("Unconfirmed change");
        await dialog.getByRole("button", { name: "取消", exact: true }).click();

        await expect(dialog, "Cancel closes the editor").toHaveCount(0);
        await expect(this.page.locator(".goal-card").getByRole("heading", { name: title, exact: true }), "Cancel preserves the title").toBeVisible();
    }

    async verifyGoalExecutionHistory(title: string) {
        const dialog = await this.openEditor(title);
        await dialog.getByRole("button", { name: "目標執行記錄", exact: true }).click();
        await expect(dialog.getByText("Renamed direct action", { exact: true })).toBeVisible();
        await expect(dialog.getByText(/188 分鐘/)).toBeVisible();

        await dialog.getByRole("button", { name: "＋ 新增目標執行記錄", exact: true }).click();
        await dialog.getByLabel("行動名稱").fill("Independent goal observation");
        await dialog.getByLabel("執行結果／備註").fill("Separate event on the same goal");
        await dialog.getByRole("button", { name: "儲存執行記錄", exact: true }).click();
        await expect(dialog.getByText("Independent goal observation", { exact: true })).toBeVisible();
        await dialog.getByRole("button", { name: "取消", exact: true }).click();
    }

    async verifyDailyGoalLabel(title: string, label: string) {
        await this.showDailyGoals();
        await expect(this.goalCard(title).getByText(label, { exact: true }), "Owner sees the label on the goal").toBeVisible();
    }

    async editDailyDescription(title: string, description: string) {
        await this.beginDailyDescription(title, description);
        await this.confirmGoal();
        await expect(this.page.getByText("草稿已儲存", { exact: true }), "Owner's edit is automatically saved").toBeVisible();
    }

    /** Leaves the goal dialog open with an unconfirmed description. */
    async beginDailyDescription(title: string, description: string) {
        await this.showDailyGoals();
        const dialog = await this.openEditor(title);
        await dialog.locator("#goal-description").fill(description);
    }

    async beginDailyGoal(title: string) {
        await this.showDailyGoals();
        await this.page.locator(".planning-column").first().getByRole("button", { name: "＋ 新增目標" }).click();
        await this.page.getByRole("dialog", { name: "新增目標", exact: true }).locator("#goal-title").fill(title);
    }

    async confirmGoal() {
        await this.page.getByRole("button", { name: "確認修改", exact: true }).click();
        await expect(this.page.getByRole("dialog"), "Confirmation closes the goal dialog").toHaveCount(0);
    }

    async expectDescription(title: string, texts: string[]) {
        const dialog = await this.openEditor(title);
        for (const text of texts) {
            await expect(dialog.locator("#goal-description")).toHaveValue(new RegExp(text));
        }

        await dialog.getByRole("button", { name: "取消", exact: true }).click();
    }

    private async showScale(name: string) {
        await this.page.getByLabel("規劃尺度", { exact: true }).getByRole("button", { name, exact: true }).click();
    }

    private column(title: string | RegExp) {
        return this.page.locator(".planning-column").filter({ has: this.page.getByRole("heading", { name: title }) });
    }

    /** Adds a goal in the column of the month or week containing the date. */
    async planPeriodGoal(title: string, scale: "月" | "週", date: string) {
        await this.showPeriods(scale, date);
        await this.periodColumn(scale, date).getByRole("button", { name: "＋ 新增目標" }).click();
        await this.page.getByRole("dialog", { name: "新增目標", exact: true }).locator("#goal-title").fill(title);
        await this.confirmGoal();
        await expect(this.page.getByText("草稿已儲存", { exact: true })).toBeVisible();
    }

    async showPeriods(scale: "月" | "週", date: string) {
        await this.showScale(scale);
        await this.page.getByLabel("年份", { exact: true }).fill(scale === "週" ? String(PlanningCalendar.weekYear(PlanningCalendar.weekStart(date))) : date.slice(0, 4));
    }

    periodColumn(scale: "月" | "週", date: string) {
        return this.column(scale === "週" ? new RegExp("· " + PlanningCalendar.weekStart(date).slice(5) + "$") : new RegExp("^" + Number(date.slice(5, 7)) + " 月$"));
    }

    /** Creates a yearly goal, then narrows it to the quarter containing the date with a quarterly target. */
    async planQuarterGoal(title: string, date: string) {
        await this.showScale("年");
        await this.column(date.slice(0, 4) + " 年").getByRole("button", { name: "＋ 新增目標" }).click();

        const dialog = this.page.getByRole("dialog", { name: "新增目標", exact: true });
        await dialog.locator("#goal-title").fill(title);
        await dialog.getByLabel("規劃尺度").selectOption({ label: "季" });
        await dialog.getByLabel("配置日期").fill(date);

        await dialog.getByText("執行頻率與達成條件（選填）", { exact: true }).click();
        await dialog.getByRole("button", { name: "＋ 新增達成條件" }).click();
        await dialog.getByLabel("評估週期").selectOption({ label: "季" });
        await dialog.getByRole("button", { name: "確認修改" }).click();

        await this.showScale("季");
        await expect(this.page.locator(".planning-column"), "A year shows its four quarters").toHaveCount(4);
        await this.verifyQuarter(title, date);
    }

    async verifyQuarter(title: string, date: string) {
        await this.showScale("季");
        const quarter = Math.ceil(Number(date.slice(5, 7)) / 3);

        await expect(this.column(new RegExp("^第 " + quarter + " 季")).getByRole("heading", { name: title, exact: true }), "The goal sits in the quarter containing its date").toBeVisible();
    }

    async setHorizon(endDate: string, yearVision: string, weekVision: string) {
        await this.showScale("七年");
        await this.page.getByRole("button", { name: "設定七年終點", exact: true }).click();

        const dialog = this.page.getByRole("dialog", { name: "七年終點", exact: true });
        await dialog.getByLabel("終點日", { exact: true }).fill(endDate);
        await dialog.locator("#horizon-year").fill(yearVision);
        await dialog.locator("#horizon-week").fill(weekVision);

        await dialog.getByRole("button", { name: "儲存", exact: true }).click();
        await expect(dialog).toHaveCount(0);
    }

    async beginHorizonVisions(yearVision: string, weekVision: string) {
        await this.showScale("七年");
        await this.page.getByRole("button", { name: /七年終點$/ }).click();

        await this.page.locator("#horizon-year").fill(yearVision);
        await this.page.locator("#horizon-week").fill(weekVision);
    }

    get horizonDialog() {
        return this.page.getByRole("dialog", { name: "七年終點", exact: true });
    }

    async saveHorizon() {
        await this.horizonDialog.getByRole("button", { name: "儲存", exact: true }).click();
    }

    async addHorizonGoal(title: string, dimension: string) {
        await this.column("終點時要達成的目標").getByRole("button", { name: "＋ 新增目標" }).click();
        const dialog = this.page.getByRole("dialog", { name: "新增目標", exact: true });
        await dialog.locator("#goal-title").fill(title);
        await dialog.locator("#goal-dimension").selectOption({ label: dimension });
        await dialog.getByRole("button", { name: "確認修改" }).click();
    }

    async verifyHorizon(endDate: string, visions: string[]) {
        await this.showScale("七年");
        const panel = this.page.getByRole("region", { name: "七年終點", exact: true });

        await expect(panel.getByRole("heading", { name: "終點日 " + endDate, exact: true })).toBeVisible();
        for (const vision of visions) {
            await expect(panel.getByText(vision, { exact: true })).toBeVisible();
        }
    }

    horizonRow(dimension: string) {
        return this.page.getByRole("region", { name: "通往終點的總覽", exact: true }).getByRole("row").filter({ has: this.page.getByRole("rowheader", { name: dimension, exact: true }) });
    }

    async publish() {
        await this.page.getByRole("button", { name: "正式儲存", exact: true }).click();
        await expect(this.page.getByText("正式版本已儲存", { exact: true })).toBeVisible();
    }

    async returnToday() {
        await this.page.getByRole("button", { name: "今日", exact: true }).click();
    }
}

export class FocusPage {
    constructor(private readonly page: Page) {}

    async commit(goalTitle: string, outcome: string) {
        await this.page.getByRole("button", { name: "☆ 選擇核心目標" }).click();
        const dialog = this.page.getByRole("dialog");
        await dialog.getByRole("combobox", { name: "正式目標", exact: true }).fill(goalTitle.slice(0, 15));
        await dialog.getByRole("option", { name: "企業 · " + goalTitle, exact: true }).click();
        await this.page.getByRole("button", { name: "設為核心目標", exact: true }).click();

        await this.page.getByRole("button", { name: "調整今日安排" }).click();
        await this.page.locator("#focus-outcome").fill(outcome);
        await this.page.getByLabel("時間預算（小時）").fill("3");
        await this.page.getByRole("button", { name: "確認今日安排" }).click();
        await expect(this.page.getByText(outcome, { exact: true })).toBeVisible();
    }

    async recordProgress(outcome: string) {
        await this.page.getByRole("button", { name: "回報進度", exact: true }).click();
        await this.page.locator("#check-in-outcome").fill(outcome);
        await this.page.getByLabel("本段投入（分鐘）").fill("25");
        await this.page.getByRole("button", { name: "儲存回報" }).click();
        await expect(this.page.getByText("進度已回報", { exact: true }), "Check-in must be acknowledged").toBeVisible();
    }
}

/** The six-times book: a line in the day's heading and on every page; its page and decisions open from buttons. */
export class AwarenessPage {
    constructor(private readonly page: Page) {}

    private get board() {
        return this.page.getByRole("region", { name: "六時書", exact: true });
    }

    private get review() {
        return this.page.getByRole("region", { name: "六時書回顧", exact: true });
    }

    private get entry() {
        return this.page.getByRole("region", { name: "記念頭", exact: true });
    }

    /** The front dialog, because a note opens on top of the book. */
    get dialog() {
        return this.page.getByRole("dialog").last();
    }

    private async expectDialogClosed(action: () => Promise<void>) {
        const open = await this.page.getByRole("dialog").count();

        await action();
        await expect(this.page.getByRole("dialog")).toHaveCount(open - 1);
    }

    async openFromHeading(name: string | RegExp) {
        await this.entry.getByRole("button", { name }).click();
    }

    async openFromPDCA(name: string) {
        await this.page.locator(".awareness-openers").getByRole("button", { name, exact: true }).click();
    }

    async close() {
        await this.expectDialogClosed(() => this.page.keyboard.press("Escape"));
    }

    /** The day keeps its shape: one heading row, and the two PDCA texts side by side with nothing unfolded. */
    async verifyCompactDay() {
        const heading = (await this.page.locator(".page-heading").boundingBox())!;
        const entry = (await this.entry.boundingBox())!;
        const date = (await this.page.locator(".day-actions").boundingBox())!;

        expect(entry.y + entry.height, "The entry stays inside the heading").toBeLessThanOrEqual(heading.y + heading.height);
        expect(entry.x + entry.width, "The entry sits left of the date").toBeLessThanOrEqual(date.x);

        const check = (await this.page.locator("#pdca-3").boundingBox())!;
        const act = (await this.page.locator("#pdca-4").boundingBox())!;
        expect(check.y, "C and A stay side by side").toBe(act.y);
        await expect(this.board, "The book stays folded").toHaveCount(0);
    }

    note(text: string) {
        return this.board.getByRole("article").filter({ hasText: text });
    }

    pick(list: string, text: string) {
        return this.review.getByRole("group", { name: list, exact: true }).getByRole("checkbox", { name: text, exact: true });
    }

    async captureByKeyboard(line: string) {
        await this.page.keyboard.press("Alt+KeyM");
        await expect(this.dialog.getByRole("textbox"), "The owner can type right away").toBeFocused();

        await this.page.keyboard.type(line);
        await this.expectDialogClosed(() => this.page.keyboard.press("Enter"));
    }

    async captureWithMouse(line: string, side: string) {
        await this.page.getByRole("button", { name: "＋ 記一筆", exact: true }).click();
        await this.dialog.getByRole("textbox").fill(line);
        await this.dialog.getByRole("radio", { name: side, exact: true }).check();
        await this.expectDialogClosed(() => this.dialog.getByRole("button", { name: "記下", exact: true }).click());
    }

    /** Writes at the top of the day without opening anything; the follow-up is optional. */
    async captureAtTop(line: string, side: string, todo?: string) {
        const { entry } = this;
        await expect(entry.getByRole("textbox"), "The owner writes without scrolling").toBeInViewport();
        await entry.getByRole("textbox").fill(line);
        await entry.getByRole("radio", { name: side, exact: true }).check();

        if (todo !== undefined) {
            await entry.getByRole("button", { name: "＋ 要做的", exact: true }).click();
            await entry.getByLabel(/^要做的/).fill(todo);
        }

        await entry.getByRole("button", { name: "記下", exact: true }).click();
        await expect(entry.getByRole("status"), "The owner sees that it was kept").toHaveText("✓ 已記下");
        await expect(entry.getByRole("textbox"), "The entry is ready for the next thought").toHaveValue("");
    }

    async openNote(text: string) {
        await this.note(text).getByRole("button", { name: /^編輯/ }).click();
    }

    async saveDialog() {
        await this.expectDialogClosed(() => this.dialog.getByRole("button", { name: "儲存", exact: true }).click());
    }

    async addTodo(text: string, todo: string) {
        await this.note(text).getByRole("button", { name: "＋ 要做的", exact: true }).click();
        await expect(this.dialog.getByLabel(/^要做的/), "The follow-up field is ready for typing").toBeFocused();

        await this.page.keyboard.type(todo);
        await this.saveDialog();
    }

    async writeNextTime(nextTime: string) {
        await this.review.getByRole("button", { name: "＋ 寫下次怎麼做", exact: true }).click();
        await this.page.keyboard.type(nextTime);
        await this.saveDialog();

        await expect(this.review.getByText("下次：" + nextTime, { exact: true })).toBeVisible();
    }

    /** Leaves the suggested day, which is tomorrow. */
    async arrangeAction(title: string, cell: string) {
        await this.review.getByRole("button", { name: "＋ 安排行動", exact: true }).click();
        await this.dialog.getByLabel("要做什麼").fill(title);
        await this.dialog.getByLabel("放進九宮格").selectOption({ label: cell });
        await this.expectDialogClosed(() => this.dialog.getByRole("button", { name: "安排", exact: true }).click());

        await expect(this.review.getByText("要做：" + title)).toBeVisible();
    }

    async arrangeTodo(text: string) {
        await this.note(text).getByRole("button", { name: "→ 安排到九宮格", exact: true }).click();
        await this.expectDialogClosed(() => this.dialog.getByRole("button", { name: "安排", exact: true }).click());
        await expect(this.note(text).getByRole("checkbox"), "The arranged action replaces the separate tick").toHaveCount(0);
    }

    async addBestToJournal() {
        await this.review.getByRole("button", { name: "帶入成功日記", exact: true }).click();
        await expect(this.review.getByRole("button", { name: "已在成功日記", exact: true }), "The same moment is not added twice").toBeDisabled();
    }

    async showDay(label: string) {
        await this.board.getByRole("button", { name: label, exact: true }).click();
    }

    async replaceTheme(previous: string, next: string) {
        await this.board.getByRole("button", { name: "種子設定", exact: true }).click();
        await this.dialog.getByRole("button", { name: "移除 " + previous, exact: true }).click();
        await this.dialog.getByRole("button", { name: "＋ 新增種子", exact: true }).click();
        await this.dialog.getByRole("textbox").last().fill(next);
        await this.saveDialog();
    }
}

export class SettingsPage {
    constructor(private readonly page: Page) {}

    async open(section: string) {
        await this.page.getByRole("button", { name: "設定", exact: true }).click();
        await this.page.getByRole("button", { name: section, exact: true }).click();
    }

    async createSpace(name: string) {
        await this.open("空間");
        await this.page.getByRole("button", { name: "＋ 新增空間", exact: true }).click();
        await this.page.getByLabel("空間名稱", { exact: true }).fill(name);
        await this.page.getByRole("button", { name: "建立", exact: true }).click();
        await expect(this.page.locator(".settings-list").getByText(name, { exact: true })).toBeVisible();
    }

    async replaceCompassDimension(position: number, name: string) {
        await this.page.getByRole("button", { name: "設定目前空間" }).click();
        const dialog = this.page.getByRole("dialog");
        await dialog.getByRole("button", { name: "九宮格", exact: true }).click();
        await this.page.locator("#compass-position-" + position).selectOption({ label: name });
        await this.page.getByRole("button", { name: "儲存羅盤設定", exact: true }).click();
        await expect(dialog.getByText("設定已儲存", { exact: true })).toBeVisible();
        await dialog.getByRole("button", { name: "關閉", exact: true }).click();
    }

    async verifyPermissionSelection() {
        const personal = this.page.getByRole("group", { name: "個人", exact: true });
        const business = this.page.getByRole("group", { name: "企業", exact: true });
        const shared = this.page.getByRole("group", { name: "個人共用權限", exact: true });

        await personal.getByRole("button", { name: "全選", exact: true }).click();
        await expect(personal.locator("input[type=checkbox]:not(:checked)")).toHaveCount(0);
        await expect(business.locator("input[type=checkbox]:checked")).toHaveCount(0);
        await expect(shared.locator("input[type=checkbox]:checked")).toHaveCount(0);

        await this.page.getByRole("button", { name: "全選所有權限", exact: true }).click();
        for (const group of [personal, business, shared]) {
            await expect(group.locator("input[type=checkbox]:not(:checked)")).toHaveCount(0);
        }

        await business.getByRole("button", { name: "取消全選", exact: true }).click();
        await expect(business.locator("input[type=checkbox]:checked")).toHaveCount(0);
        await expect(personal.locator("input[type=checkbox]:not(:checked)")).toHaveCount(0);
        await expect(shared.locator("input[type=checkbox]:not(:checked)")).toHaveCount(0);

        await business.getByRole("button", { name: "全選", exact: true }).click();
        await business.getByLabel("新增及修改執行記錄", { exact: true }).uncheck();
        await expect(business.getByRole("button", { name: "全選", exact: true })).toBeVisible();
        await this.page.getByRole("button", { name: "全選所有權限", exact: true }).click();
        await this.page.getByRole("button", { name: "取消全選所有權限", exact: true }).click();
        for (const group of [personal, business, shared]) {
            await expect(group.locator("input[type=checkbox]:checked")).toHaveCount(0);
        }
        await expect(this.page.getByRole("button", { name: "建立憑證", exact: true })).toBeDisabled();
        await expect(this.page.getByLabel("永久有效（直到撤銷）")).not.toBeChecked();
        await expect(this.page.getByLabel("有效天數（1–90）")).toHaveValue("60");
    }

    async issueAssistantToken(name: string, space: string, permissions: string[] = []) {
        return this.issueMultiSpaceToken(name, [{ space, permissions: ["正式規劃與目標", "執行記錄、指標及達成情況", "每日核心安排、檢查點及恢復點", ...permissions] }]);
    }

    async issueMultiSpaceToken(name: string, grants: { space: string; permissions: string[] }[], personalPermissions: string[] = [], unlimited = false, fullAccess = false) {
        await this.open("外部助理");
        await this.page.locator("#assistant-name").fill(name);

        for (const grant of grants) {
            const group = this.page.getByRole("group", { name: grant.space, exact: true });
            for (const permission of grant.permissions) {
                await group.getByLabel(permission, { exact: true }).check();
            }
        }
        const personal = this.page.getByRole("group", { name: "個人共用權限" });
        for (const permission of personalPermissions) {
            await personal.getByLabel(permission, { exact: true }).check();
        }

        if (fullAccess) {
            await this.page.locator("#assistant-full-access").check();
        }

        await expect(this.page.getByLabel("有效天數（1–90）")).toHaveValue("60");
        if (unlimited) {
            await this.page.getByLabel("永久有效（直到撤銷）", { exact: true }).check();
            await expect(this.page.getByLabel("有效天數（1–90）")).toBeDisabled();
        }

        await this.page.getByRole("button", { name: "建立憑證", exact: true }).click();

        const field = this.page.locator("#assistant-token");
        await expect(field, "Owner should receive a new assistant credential").toBeVisible();
        const token = await field.inputValue();
        await this.page.getByRole("button", { name: "隱藏憑證" }).click();
        const card = this.page.locator(".goal-card").filter({ hasText: name });
        await expect(card, "Newly issued credential remains in the owner's list").toBeVisible();
        if (unlimited) {
            await expect(card.getByText("到期：永久有效", { exact: false })).toBeVisible();
        }

        return token;
    }

    async setFullAssistantAccess(name: string, enabled: boolean) {
        const card = this.page.locator(".goal-card").filter({ hasText: name });
        const toggle = card.getByRole("checkbox", { name: "全部助理權限（含未來新增）", exact: true });
        if (enabled) {
            this.page.once("dialog", dialog => dialog.accept());
        }

        await toggle.click();
        await expect(toggle, "Owner updates access mode without replacing the credential").toBeChecked({ checked: enabled });
    }

    async revokeAssistantToken(name: string) {
        const card = this.page.locator(".goal-card").filter({ hasText: name });
        await card.getByRole("button", { name: "撤銷", exact: true }).click();
        await expect(card.getByText("已撤銷", { exact: false }), "Revocation should be visible to owner").toBeVisible();
    }
}

export class TimePlanPage {
    constructor(private readonly page: Page) {}

    async verifyBlock(label: string) {
        await expect(this.page.locator(".day-plan").getByRole("button", { name: label, exact: true }), "Planned block is visible in the owner's timeline").toBeVisible();
    }

    private async verifyReadableBlock(timeline: Locator, label: string) {
        const block = timeline.getByRole("button", { name: label, exact: true });
        await expect(block, "Scheduled time block is visible").toBeVisible();

        await expect.poll(() => block.evaluate(element => {
            const bounds = element.getBoundingClientRect();
            const title = element.querySelector("strong");
            const time = element.querySelector("small");
            if (!title || !time) {
                return false;
            }

            return [title, time].every(line => {
                const range = document.createRange();
                range.selectNodeContents(line);
                const text = range.getBoundingClientRect();
                const visible = line.getBoundingClientRect();
                return text.height > 0 && text.top >= Math.max(bounds.top, visible.top) - 1
                    && text.bottom <= Math.min(bounds.bottom, visible.bottom) + 1;
            });
        }), { message: "Title and time range must both fit inside the scheduled block without vertical clipping" }).toBe(true);
    }

    private async verifyCompactHours(timeline: Locator, maximumEmptyHeight: number) {
        const hours = timeline.locator(".time-hour");
        const emptyHour = await hours.first().boundingBox();
        const occupiedHour = await hours.nth(6).boundingBox();
        expect(emptyHour, "Empty 07:00 hour is displayed").not.toBeNull();
        expect(occupiedHour, "13:00 hour contains short appointments").not.toBeNull();

        expect(emptyHour!.height, "An empty hour stays compact even when another hour has short appointments").toBeLessThanOrEqual(maximumEmptyHeight + 1);
        expect(occupiedHour!.height, "Only the crowded hour expands").toBeGreaterThan(emptyHour!.height);
    }

    async verifyShortBlocks(labels: string[]) {
        const overview = this.page.locator(".day-plan .time-timeline");
        await this.verifyCompactHours(overview, 34);

        for (const label of labels) {
            await this.verifyReadableBlock(overview, label);
        }

        await this.page.getByRole("button", { name: "編排時間 ↗", exact: true }).click();
        const dialog = this.page.getByRole("dialog");
        const timeline = dialog.locator(".time-timeline");
        await this.verifyCompactHours(timeline, 54);

        for (const label of labels) {
            await this.verifyReadableBlock(timeline, label);
        }

        const emptyHour = timeline.locator(".time-hour").first();
        const bounds = await emptyHour.boundingBox();
        await emptyHour.click({ position: { x: 10, y: bounds!.height / 2 } });
        await expect(dialog.locator("#time-block-start"), "Clicking the middle of a compressed hour still selects 07:30").toHaveValue("450");
        await dialog.getByRole("button", { name: "取消", exact: true }).click();
        await dialog.getByRole("button", { name: "關閉", exact: true }).click();
    }

    async dragBlock(label: string, hour: number, updatedLabel: string) {
        await this.page.getByRole("button", { name: "編排時間 ↗", exact: true }).click();
        const dialog = this.page.getByRole("dialog");
        const timeline = dialog.locator(".time-timeline");
        const block = timeline.getByRole("button", { name: label, exact: true });
        const target = timeline.locator(".time-hour").nth(hour - 7);
        const bounds = await target.boundingBox();

        await block.dragTo(target, {
            sourcePosition: { x: 12, y: 2 },
            targetPosition: { x: 12, y: bounds!.height / 2 },
        });
        await this.verifyReadableBlock(timeline, updatedLabel);
        await dialog.getByRole("button", { name: "關閉", exact: true }).click();
        await this.verifyBlock(updatedLabel);
    }

    async moveBlock(label: string, minute: number, updatedLabel: string) {
        await this.page.locator(".day-plan").getByRole("button", { name: label, exact: true }).click();
        await this.page.locator("#time-block-start").selectOption(String(minute));
        await this.page.getByRole("button", { name: "儲存行程", exact: true }).click();
        await this.page.getByRole("button", { name: "關閉", exact: true }).click();

        await this.verifyBlock(updatedLabel);
    }
}

/** The dialog that asks what limits a month or week most. */
export class BottleneckPage {
    constructor(private readonly page: Page) {}

    get dialog() {
        return this.page.getByRole("dialog", { name: /的瓶頸$/ });
    }

    async write(content: string, evidence: string, nextAction: string) {
        await this.dialog.locator("#bottleneck-content").fill(content);
        await this.dialog.locator("#bottleneck-evidence").fill(evidence);
        await this.dialog.locator("#bottleneck-next").fill(nextAction);
        await this.save();
    }

    async choose(change: "還在" | "解開了" | "換了") {
        await this.dialog.getByRole("button", { name: change, exact: true }).click();
    }

    async save() {
        await this.dialog.getByRole("button", { name: "儲存瓶頸", exact: true }).click();
    }
}

export class ReviewPage {
    constructor(private readonly page: Page) {}

    async write(reflection: string, improvement: string) {
        await this.page.getByRole("button", { name: "週期回顧", exact: true }).click();
        await this.page.locator("#review-reflection").fill(reflection);
        await this.page.locator("#review-improvement").fill(improvement);
    }

    async save() {
        await this.page.getByRole("button", { name: "儲存回顧" }).click();
    }

    async expectSaved() {
        await expect(this.page.getByText("回顧已儲存", { exact: true })).toBeVisible();
    }

    async verifyQuarterAchievement(switcher: SpaceSwitcherPage, goalTitle: string) {
        await this.page.getByRole("button", { name: "週期回顧", exact: true }).click();
        await this.page.getByRole("button", { name: "個別空間", exact: true }).click();
        await switcher.select("企業");
        await this.page.getByLabel("週期").selectOption({ label: "季" });

        const goal = this.page.locator("details.goal-card").filter({ hasText: goalTitle });
        await goal.locator("summary").click();
        await expect(goal.getByText(/已達成/), "The quarter review evaluates the whole quarter").toBeVisible();
    }

    async verifySharedAndSpaceReviews(switcher: SpaceSwitcherPage, goalTitle: string) {
        await this.page.getByRole("button", { name: "週期回顧", exact: true }).click();
        await expect(this.page.getByRole("heading", { name: "個人整體回顧" })).toBeVisible();
        await expect(this.page.getByRole("group", { name: "管理空間" })).toHaveCount(0);
        await expect(this.page.getByText("企業 · " + goalTitle, { exact: true })).toBeVisible();

        await this.page.locator("#review-reflection").fill("Whole-person weekly review");
        await this.page.getByRole("button", { name: "儲存回顧" }).click();
        await expect(this.page.getByText("回顧已儲存", { exact: true })).toBeVisible();

        await this.page.getByRole("button", { name: "個別空間", exact: true }).click();
        await switcher.select("企業");
        await expect(this.page.getByRole("heading", { name: "空間週期回顧" })).toBeVisible();
        await expect(this.page.locator("#review-reflection")).toHaveValue("");
        await this.page.locator("#review-reflection").fill("Enterprise weekly review");
        await this.page.getByRole("button", { name: "儲存回顧" }).click();
        await expect(this.page.getByText("回顧已儲存", { exact: true })).toBeVisible();

        await this.page.getByRole("button", { name: "整體回顧", exact: true }).click();
        await expect(this.page.locator("#review-reflection")).toHaveValue("Whole-person weekly review");
        const download = this.page.waitForEvent("download");
        await this.page.getByRole("button", { name: "匯出個人及各空間資料" }).click();
        expect((await download).suggestedFilename()).toMatch(/\.json$/);
    }
}
