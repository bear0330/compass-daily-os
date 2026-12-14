import { test, expect } from "@playwright/test";
import { DailyPage, LoginPage, PlanningPage, FocusPage } from "./BrowserPages.ts";

test("Owner plans an outcome, records focus progress and keeps daily entries isolated by space", async ({ page, request }) => {
    expect((await request.get("/api/v1/spaces")).status(), "Private API must reject unauthenticated requests").toBe(401);

    const login = new LoginPage(page);
    const daily = new DailyPage(page);
    const planning = new PlanningPage(page);
    const focus = new FocusPage(page);
    await login.initializeOwner("owner@example.test", "local-test-password-123", "local-test-initialization-token");
    await expect(page.locator(".compass-cell")).toHaveCount(9);
    await expect(page.locator("#journal")).toHaveValue("");

    await daily.record("Personal reflection", "Completed the morning reflection");
    const date = await page.locator("#entry-date").inputValue();
    const personalId = await page.getByLabel("管理空間").inputValue();
    await page.getByLabel("管理空間").selectOption({ label: "企業" });
    await expect(page.locator("#journal")).toHaveValue("");
    const businessId = await page.getByLabel("管理空間").inputValue();

    await planning.open();
    await planning.createGoal("Publish service introduction");
    await page.getByRole("button", { name: "儲存草稿", exact: true }).click();
    await expect(page.getByText("草稿已儲存", { exact: true })).toBeVisible();
    const before = await page.request.get("/api/v1/spaces/" + businessId + "/objectives");
    expect((await before.json()).goals).toHaveLength(0);
    await planning.publish();
    await planning.returnToday();

    await focus.commit("Complete an article draft");
    await focus.recordProgress("Outline completed");
    await daily.record("Business reflection", "Draft started");
    const current = await page.request.get("/api/v1/spaces/" + businessId + "/daily-focus/" + date);
    expect(current.ok()).toBe(true);
    const data = await current.json();
    expect(data.focus.budgetMinutes).toBe(180);
    expect(data.checkIns[0].outcome, "Check-in outcome persists").toBe("Outline completed");
    const events = await page.request.get("/api/v1/spaces/" + businessId + "/execution-records?from=" + date + "&to=" + date);
    expect(events.ok(), "Shared execution API is readable after check-in").toBe(true);
    const records = await events.json();
    expect(records.filter((record: { id: number }) => record.id === data.checkIns[0].executionId), "Check-in creates exactly one shared execution event").toHaveLength(1);

    const personal = await page.request.get("/api/v1/spaces/" + personalId + "/daily-entries/" + date);
    expect((await personal.json()).journal).toBe("Personal reflection");
    await page.getByLabel("主題").selectOption("3");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
    await page.getByLabel("管理空間").selectOption({ label: "企業" });
    await daily.verify("Business reflection", "Draft started");
    await expect(page.getByText("Complete an article draft", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "登出", exact: true }).click();
    await expect(page.locator("#sign-in")).toBeVisible();
    expect((await page.request.get("/api/v1/spaces/" + businessId + "/daily-entries/" + date)).status()).toBe(401);
});
