import { test, expect } from "@playwright/test";
import { DailyPage, LoginPage } from "./BrowserPages.ts";

test("Owner initializes a blank workspace, records the day and reloads the saved data", async ({ page, request }) => {
    const response = await request.get("/api/v1/compasses");
    expect(response.status(), "Private API must reject unauthenticated requests").toBe(401);

    const login = new LoginPage(page);
    const daily = new DailyPage(page);
    await login.initializeOwner("owner@example.test", "local-test-password-123", "local-test-initialization-token");
    await expect(page.locator(".compass-cell"), "The life compass has nine editable cells").toHaveCount(9);
    await expect(page.locator("#journal"), "The first day starts empty").toHaveValue("");

    await daily.record("Review the main business question", "Completed the morning reflection");
    const date = await page.locator("#entry-date").inputValue();
    await page.reload();
    await daily.verify("Review the main business question", "Completed the morning reflection");

    const saved = await page.request.get("/api/v1/daily-entries/" + date);
    expect(saved.ok(), "Saved entry is accessible through the same HTTP API").toBe(true);
    const entry = await saved.json();
    expect(entry.id, "An independent SQLite row ID exists").toBeGreaterThan(0);
    expect(entry.journal, "The persisted journal matches the browser input").toBe("Review the main business question");

    await page.getByRole("button", { name: "登出", exact: true }).click();
    await expect(page.locator("#sign-in")).toBeVisible();
    expect((await page.request.get("/api/v1/daily-entries/" + date)).status(), "Logout revokes access to private data").toBe(401);
});
