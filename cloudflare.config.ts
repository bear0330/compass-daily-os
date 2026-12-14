import { bindings, defineConfig, exports as workerExports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
    worker: {
        name: "compass-daily-os",
        entrypoint,
        compatibilityDate: "2026-12-13",
        compatibilityFlags: ["nodejs_compat"],
        env: {
            WORKSPACE: bindings.durableObject("Workspace"),
            ASSETS: bindings.assets(),
        },
        exports: {
            Workspace: workerExports.durableObject({ storage: "sqlite" }),
        },
        assets: { runWorkerFirst: true },
    },
});
