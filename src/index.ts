import { AwarenessMigration } from "./infrastructure/AwarenessMigration.ts";
import { AwarenessRepository } from "./infrastructure/AwarenessRepository.ts";
import { AwarenessService } from "./application/AwarenessService.ts";
import { BottleneckMigration } from "./infrastructure/BottleneckMigration.ts";
import { BottleneckRepository } from "./infrastructure/BottleneckRepository.ts";
import { BottleneckService } from "./application/BottleneckService.ts";
import { HorizonMigration } from "./infrastructure/HorizonMigration.ts";
import { SQLiteHorizonRepository } from "./infrastructure/HorizonRepository.ts";
import { ExecutionLabelMigration } from "./infrastructure/ExecutionLabelMigration.ts";
import { DirectGoalActionMigration } from "./infrastructure/DirectGoalActionMigration.ts";
import { PersonalReviewMigration } from "./infrastructure/PersonalReviewMigration.ts";
import { PersonalAccessMigration } from "./infrastructure/PersonalAccessMigration.ts";
import { PersonalDailyMigration } from "./infrastructure/PersonalDailyMigration.ts";
import { PersonalTimeBlockMigration } from "./infrastructure/PersonalTimeBlockMigration.ts";
import { PersonalDailyRepository } from "./infrastructure/PersonalDailyRepository.ts";
import { PersonalDailyService } from "./application/PersonalDailyService.ts";
import { WorkAssessmentSeed } from "./infrastructure/WorkAssessmentSeed.ts";
import { CompassDimensionMigration } from "./infrastructure/CompassDimensionMigration.ts";
import { CheckpointMigration } from "./infrastructure/CheckpointMigration.ts";
import { RemoteMCP } from "./mcp/RemoteMCP.ts";
import { ActionContinuationMigration } from "./infrastructure/ActionContinuationMigration.ts";
import { DailyComparisonService } from "./application/DailyComparisonService.ts";
import { TimeBlockMigration } from "./infrastructure/TimeBlockMigration.ts";
import { TimeBlockRepository } from "./infrastructure/TimeBlockRepository.ts";
import { TimeBlockService } from "./application/TimeBlockService.ts";
import { ChecklistMigration } from "./infrastructure/ChecklistMigration.ts";
import { DurableObject } from "cloudflare:workers";
import { WorkStateMigration } from "./infrastructure/WorkStateMigration.ts";
import { FocusDetailMigration } from "./infrastructure/FocusDetailMigration.ts";
import { AccessMigration } from "./infrastructure/AccessMigration.ts";
import { AccessRepository } from "./infrastructure/AccessRepository.ts";
import { AccessService } from "./application/AccessService.ts";
import { MetadataMigration } from "./infrastructure/MetadataMigration.ts";
import { ReviewMigration } from "./infrastructure/ReviewMigration.ts";
import { ReviewRepository } from "./infrastructure/ReviewRepository.ts";
import { ReviewService } from "./application/ReviewService.ts";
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
        ReviewMigration.run(context.storage);
        MetadataMigration.run(context.storage);
        AccessMigration.run(context.storage);
        FocusDetailMigration.run(context.storage);
        WorkStateMigration.run(context.storage);
        ChecklistMigration.run(context.storage);
        TimeBlockMigration.run(context.storage);
        ActionContinuationMigration.run(context.storage);
        CheckpointMigration.run(context.storage);
        CompassDimensionMigration.run(context.storage);
        WorkAssessmentSeed.run(context.storage);
        PersonalDailyMigration.run(context.storage);
        PersonalTimeBlockMigration.run(context.storage);
        PersonalAccessMigration.run(context.storage);
        PersonalReviewMigration.run(context.storage);
        DirectGoalActionMigration.run(context.storage);
        ExecutionLabelMigration.run(context.storage);
        HorizonMigration.run(context.storage);
        AwarenessMigration.run(context.storage);
        BottleneckMigration.run(context.storage);

        const planning = new PlanningService(new SQLitePlanningRepository(context.storage), new SQLiteHorizonRepository(context.storage));
        const bottlenecks = new BottleneckService(new BottleneckRepository(context.storage), planning);
        const workspace = new WorkspaceService(new SQLiteWorkspaceRepository(context.storage));
        const personalDaily = new PersonalDailyService(new PersonalDailyRepository(context.storage));
        const executionRepository = new ExecutionRepository(context.storage);
        const focus = new FocusService(new SQLiteFocusRepository(context.storage, executionRepository));
        const execution = new ExecutionService(executionRepository, planning);
        const awareness = new AwarenessService(new AwarenessRepository(context.storage), execution);
        const fields = new CustomFieldService(new CustomFieldRepository(context.storage));
        const timeBlocks = new TimeBlockService(new TimeBlockRepository(context.storage));
        const review = new ReviewService(new ReviewRepository(context.storage), planning, execution, workspace, focus, fields, timeBlocks, personalDaily, awareness, bottlenecks);
        const comparison = new DailyComparisonService(timeBlocks, execution, focus);
        const access = new AccessService(new AccessRepository(context.storage));

        this.api = new WorkspaceAPI(workspace, new OwnerAuth(context.storage, env), planning, focus, execution, fields, review, access, timeBlocks, comparison, personalDaily, awareness, bottlenecks);
    }

    async fetch(request: Request) {
        return this.api.router.fetch(request);
    }
}

export default {
    async fetch(request: Request, env: Env, context: ExecutionContext): Promise<Response> {
        const path = new URL(request.url).pathname;
        if (path === RemoteMCP.path) {
            const workspace = env.WORKSPACE.get(env.WORKSPACE.idFromName("owner"));
            return RemoteMCP.handle(request, workspace, env, context);
        }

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
