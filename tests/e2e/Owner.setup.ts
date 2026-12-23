import { test as setup, expect } from "@playwright/test";
import { LoginPage } from "./BrowserPages.ts";

setup("Owner initializes a private workspace", async ({ page, request }) => {
    expect((await request.get("/api/v1/spaces")).status(), "Private API must reject unauthenticated requests").toBe(401);

    await new LoginPage(page).initializeOwner();
    await page.context().storageState({ path: LoginPage.sessionPath });
});
