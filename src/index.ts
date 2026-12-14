import { DurableObject } from "cloudflare:workers";
import { Migration } from "./infrastructure/Migration.ts";
import { SQLiteWorkspaceRepository } from "./infrastructure/WorkspaceRepository.ts";
import { WorkspaceService } from "./application/WorkspaceService.ts";
import { OwnerAuth, type AuthEnvironment } from "./infrastructure/OwnerAuth.ts";
import { WorkspaceAPI } from "./api/WorkspaceAPI.ts";
import { PlanningMigration } from "./infrastructure/PlanningMigration.ts";
import { SpaceJournalMigration } from "./infrastructure/SpaceJournalMigration.ts";
import { SQLitePlanningRepository } from "./infrastructure/PlanningRepository.ts";
import { CustomFieldMigration } from "./infrastructure/CustomFieldMigration.ts";
import { CustomFieldRepository } from "./infrastructure/CustomFieldRepository.ts";
import { CustomFieldService } from "./application/CustomFieldService.ts";
import { ExecutionMigration } from "./infrastructure/ExecutionMigration.ts";
import { ExecutionRepository } from "./infrastructure/ExecutionRepository.ts";
import { ExecutionService } from "./application/ExecutionService.ts";
import { PlanningService } from "./application/PlanningService.ts";
import { FocusService } from "./application/FocusService.ts";
import { SQLiteFocusRepository } from "./infrastructure/FocusRepository.ts";

interface Env extends AuthEnvironment {
    WORKSPACE: DurableObjectNamespace<Workspace>;
    ASSETS: Fetcher;
}

export class Workspace extends DurableObject<Env> {
    private readonly api: WorkspaceAPI;

    constructor(context: DurableObjectState, env: Env) {
        super(context, env);
        Migration.run(context.storage);
        PlanningMigration.run(context.storage);
        SpaceJournalMigration.run(context.storage);
        ExecutionMigration.run(context.storage);
        CustomFieldMigration.run(context.storage);
        const planning = new PlanningService(new SQLitePlanningRepository(context.storage));
        this.api = new WorkspaceAPI(new WorkspaceService(new SQLiteWorkspaceRepository(context.storage)), new OwnerAuth(context.storage, env), planning, new FocusService(new SQLiteFocusRepository(context.storage)), new ExecutionService(new ExecutionRepository(context.storage), planning), new CustomFieldService(new CustomFieldRepository(context.storage)));
    }

    async fetch(request: Request) {
        return this.api.router.fetch(request);
    }
}

export default {
    async fetch(request: Request, env: Env): Promise<Response> {
        const path = new URL(request.url).pathname;
        if (path.startsWith("/api/")) {
            const workspace = env.WORKSPACE.get(env.WORKSPACE.idFromName("owner"));
            const response = await workspace.fetch(request);
            const result = new Response(response.body, response);
            result.headers.set("Cache-Control", "no-store");
            return result;
        }

        const response = await env.ASSETS.fetch(request);
        const result = new Response(response.body, response);
        result.headers.set("X-Content-Type-Options", "nosniff");
        result.headers.set("Referrer-Policy", "no-referrer");
        result.headers.set("X-Frame-Options", "DENY");
        return result;
    },
} satisfies ExportedHandler<Env>;
