import type { Page } from "@playwright/test";
import { test, expect } from "./WorkspaceScenario.ts";
import { AwarenessPage } from "./BrowserPages.ts";
import { PlanningCalendar } from "../../src/domain/PlanningCalendar.ts";

/** The app as the phone keeps it: in memory, out of sight, for as long as the owner is away. */
class PhoneApp {
    constructor(private readonly page: Page) {}

    async comeBackAt(time: string) {
        await this.show("hidden");
        await this.page.clock.setFixedTime(new Date(time));
        await this.show("visible");
    }

    private async show(state: string) {
        await this.page.evaluate(value => {
            Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value });
            document.dispatchEvent(new Event("visibilitychange"));
        }, state);
    }
}

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test.beforeEach(async ({ scenario }) => {
    await scenario.open();
});

test("Owner installs Compass and its shortcut opens straight on a new thought", async ({ page, request }) => {
    const session = await page.context().newCDPSession(page);
    const { errors } = await session.send("Page.getAppManifest");
    expect(errors, "The phone understands the install information").toEqual([]);
    const { installabilityErrors } = await session.send("Page.getInstallabilityErrors");
    expect(installabilityErrors.filter(error => error.errorId !== "in-incognito"), "The browser offers installation").toEqual([]);

    const manifest = await (await request.get("/manifest.webmanifest")).json();
    const book = new AwarenessPage(page);
    await page.goto(manifest.shortcuts[0].url);
    await expect(book.dialog.getByRole("textbox")).toBeFocused();
    await page.keyboard.type("-羨慕別人");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.reload();
    await expect(page.locator(".compass-cell")).toHaveCount(9);
    await expect(page.getByRole("dialog"), "Opening again shows the day").toHaveCount(0);
});

test("Owner returns to the app the next morning and finds the new day", async ({ page, scenario }) => {
    const app = new PhoneApp(page);
    const date = page.locator(".day-actions input[type=date]");
    const entry = page.locator("#awareness-entry-line");
    const tomorrow = PlanningCalendar.addDays(scenario.date, 1);
    const dayAfter = PlanningCalendar.addDays(scenario.date, 2);

    await app.comeBackAt(tomorrow + "T08:00:00+08:00");
    await expect(date).toHaveValue(tomorrow);
    await expect(entry, "A thought can be written right away").toBeVisible();

    await entry.fill("還沒寫完的念頭");
    await app.comeBackAt(dayAfter + "T08:00:00+08:00");
    await expect(entry, "An unfinished line is not taken away").toHaveValue("還沒寫完的念頭");
    await expect(date).toHaveValue(tomorrow);
});

test("Owner's evening review continues after midnight", async ({ page, scenario }) => {
    const app = new PhoneApp(page);
    await page.clock.setFixedTime(new Date(scenario.date + "T23:50:00+08:00"));

    await app.comeBackAt(PlanningCalendar.addDays(scenario.date, 1) + "T00:05:00+08:00");
    await expect(page.locator(".day-actions input[type=date]"), "A short look at another app keeps the day under review").toHaveValue(scenario.date);
});
