import { defineConfig } from "@playwright/test";
import { LoginPage } from "./tests/e2e/BrowserPages.ts";

const origin = "http://localhost:8788";

export default defineConfig({
    testDir: "./tests/e2e",
    fullyParallel: false,
    workers: 1,
    timeout: 60000,
    reporter: [["list"], ["junit", { outputFile: "test-results/junit.xml" }]],
    use: { baseURL: origin, browserName: "chromium" },
    projects: [
        { name: "setup", testMatch: "Owner.setup.ts" },
        { name: "scenarios", testMatch: "*.spec.ts", dependencies: ["setup"], use: { storageState: LoginPage.sessionPath } },
    ],
    webServer: {
        command: "npm run dev -- --mode test -- --port 8788 --host localhost",
        url: origin,
        reuseExistingServer: false,
        gracefulShutdown: { signal: "SIGTERM", timeout: 3000 },
    },
});
