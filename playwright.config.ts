import { defineConfig } from "@playwright/test";

const origin = "http://localhost:8788";

export default defineConfig({
    testDir: "./tests/e2e",
    fullyParallel: false,
    workers: 1,
    reporter: [["list"], ["junit", { outputFile: "test-results/junit.xml" }]],
    use: { baseURL: origin, browserName: "chromium" },
    webServer: {
        command: "npm run dev -- --port 8788 --host localhost",
        url: origin,
        reuseExistingServer: false,
        env: {
            BETTER_AUTH_SECRET: "test-only-local-secret-do-not-use-in-production",
            BETTER_AUTH_URL: origin,
            OWNER_EMAIL: "owner@example.test",
            OWNER_SETUP_TOKEN: "local-test-initialization-token",
        },
    },
});
