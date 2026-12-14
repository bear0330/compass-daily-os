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
