import { expect, type Page } from "@playwright/test";

export class LoginPage {
    constructor(private readonly page: Page) {}

    async initializeOwner(email: string, password: string, token: string) {
        await this.page.goto("/");
        await this.page.getByRole("button", { name: "首次使用？初始化帳號" }).click();
        await this.page.locator("#email").fill(email);
        await this.page.locator("#password").fill(password);
        await this.page.locator("#setup-token").fill(token);
        await this.page.locator("#sign-in").click();
        await expect(this.page.getByRole("heading", { name: "今日工作台" })).toBeVisible();
    }
}

export class DailyPage {
    constructor(private readonly page: Page) {}

    async record(journal: string, success: string) {
        await this.page.locator("#journal").fill(journal);
        await this.page.locator("#success").fill(success);
        await this.page.locator("#save-daily").click();
        await expect(this.page.getByText("今日紀錄已儲存")).toBeVisible();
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
        await this.page.getByRole("button", { name: "確認修改" }).click();
        await expect(this.page.locator(".goal-card").filter({ hasText: title })).toBeVisible();
    }

    async publish() {
        await this.page.getByRole("button", { name: "正式儲存", exact: true }).click();
        await expect(this.page.getByText("正式版本已儲存", { exact: true })).toBeVisible();
    }

    async returnToday() {
        this.page.once("dialog", dialog => dialog.accept());
        await this.page.getByRole("button", { name: "今日", exact: true }).click();
    }
}

export class FocusPage {
    constructor(private readonly page: Page) {}

    async commit(outcome: string) {
        await this.page.getByLabel("核心目標", { exact: true }).selectOption({ label: "Publish service introduction" });
        await this.page.locator("#focus-outcome").fill(outcome);
        await this.page.getByLabel("時間預算（小時）").fill("3");
        await this.page.getByRole("button", { name: "確認今日安排" }).click();
        await expect(this.page.getByText("今日核心目標已確認")).toBeVisible();
    }

    async recordProgress(outcome: string) {
        await this.page.getByRole("button", { name: "回報進度", exact: true }).click();
        await this.page.locator("#check-in-outcome").fill(outcome);
        await this.page.getByLabel("本段投入（分鐘）").fill("25");
        await this.page.getByRole("button", { name: "儲存回報" }).click();
        await expect(this.page.getByText("進度已回報")).toBeVisible();
    }
}
