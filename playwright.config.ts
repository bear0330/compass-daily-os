import { defineConfig } from "@playwright/test";

const origin = "http://localhost:8788";

export default defineConfig({
    testDir: "./tests/e2e",
    fullyParallel: false,
    workers: 1,
    timeout: 60000,
    reporter: [["list"], ["junit", { outputFile: "test-results/junit.xml" }]],
    use: { baseURL: origin, browserName: "chromium" },
    webServer: {
        command: "npm run dev -- --mode test -- --port 8788 --host localhost",
        url: origin,
        reuseExistingServer: false,
        gracefulShutdown: { signal: "SIGTERM", timeout: 3000 },
    },
});
