import { existsSync, writeFileSync, unlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";

class BrowserTestRunner {
    run() {
        const path = ".dev.vars.test";
        if (existsSync(path)) {
            throw new Error("Move the existing .dev.vars.test before running the isolated browser suite");
        }

        const testVariables = [
            "BETTER_AUTH_SECRET=test-only-local-secret-do-not-use-in-production",
            "BETTER_AUTH_URL=http://localhost:8788",
            "OWNER_EMAIL=owner@example.test",
            "OWNER_SETUP_TOKEN=local-test-initialization-token",
        ];
        writeFileSync(path, testVariables.join("\n") + "\n", { flag: "wx", mode: 0o600 });
        try {
            const command = process.platform === "win32" ? "npx.cmd" : "npx";
            const result = spawnSync(command, ["playwright", "test", ...process.argv.slice(2)], { stdio: "inherit" });
            if (result.error) {
                throw result.error;
            }
            return result.status ?? 1;
        } finally {
            unlinkSync(path);
        }
    }
}

process.exitCode = new BrowserTestRunner().run();
