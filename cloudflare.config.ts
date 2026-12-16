import { bindings, defineConfig, exports as workerExports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
    worker: {
        name: "compass-daily-os",
        entrypoint,
        compatibilityDate: "2026-12-13",
        compatibilityFlags: ["nodejs_compat"],
        env: {
            WORKSPACE: bindings.durableObject({ worker: "compass-daily-os", exportName: "Workspace" }),
            BETTER_AUTH_SECRET: bindings.secret(),
            BETTER_AUTH_URL: bindings.secret(),
            OWNER_EMAIL: bindings.secret(),
            OWNER_SETUP_TOKEN: bindings.secret(),
            ASSETS: bindings.assets(),
        },
        exports: {
            Workspace: workerExports.durableObject({ storage: "sqlite" }),
        },
        observability: {
            enabled: true,
            headSamplingRate: 1,
            redactQueryString: true,
            logs: { enabled: true, invocationLogs: true, persist: true, headSamplingRate: 1 },
            traces: { enabled: true, persist: true, headSamplingRate: 1 },
        },
        assets: { runWorkerFirst: true },
    },
});
