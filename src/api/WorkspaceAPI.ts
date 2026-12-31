import { AwarenessAPI } from "./AwarenessAPI.ts";
import type { AwarenessService } from "../application/AwarenessService.ts";
import { BottleneckAPI } from "./BottleneckAPI.ts";
import type { BottleneckService } from "../application/BottleneckService.ts";
import { BottleneckMissing } from "../domain/BottleneckMissing.ts";
import { AwarenessPickLimit } from "../domain/AwarenessPickLimit.ts";
import { EditConflict } from "../domain/EditConflict.ts";
import { ExecutionConflict } from "../domain/ExecutionConflict.ts";
import { PersonalDailyAPI } from "./PersonalDailyAPI.ts";
import { PersonalDailyConflict } from "../domain/PersonalDailyConflict.ts";
import type { PersonalDailyService } from "../application/PersonalDailyService.ts";
import { PersonalTimeForbidden } from "../domain/PersonalTimeForbidden.ts";
import { GoalUpdateForbidden } from "../domain/GoalUpdateForbidden.ts";
import { GoalUpdateConflict } from "../domain/GoalUpdateConflict.ts";
import { TimePlanConflict } from "../domain/TimePlanConflict.ts";
import { CheckpointConflict } from "../domain/CheckpointConflict.ts";
import type { AuthorizedAccess } from "../shared/AccessContracts.ts";
import { DailyComparisonAPI } from "./DailyComparisonAPI.ts";
import type { DailyComparisonService } from "../application/DailyComparisonService.ts";
import { TimeBlockAPI } from "./TimeBlockAPI.ts";
import type { TimeBlockService } from "../application/TimeBlockService.ts";
import { APIQueries } from "./APIQueries.ts";
import { APIRoutes } from "./APIRoutes.ts";
import { APIResponses as R } from "./APIResponses.ts";
import { compassSchema } from "../shared/Contracts.ts";
import { AccessPolicy } from "../domain/AccessPolicy.ts";
import { AccessAPI } from "./AccessAPI.ts";
import type { AccessService } from "../application/AccessService.ts";
import { ReviewAPI } from "./ReviewAPI.ts";
import type { ReviewService } from "../application/ReviewService.ts";
import { Hono } from "hono";
import { ZodError, z } from "zod";
import { WorkspaceService } from "../application/WorkspaceService.ts";
import { OwnerAuth } from "../infrastructure/OwnerAuth.ts";
import { PlanningAPI } from "./PlanningAPI.ts";
import type { PlanningService } from "../application/PlanningService.ts";
import { CustomFieldAPI } from "./CustomFieldAPI.ts";
import type { CustomFieldService } from "../application/CustomFieldService.ts";
import { ExecutionAPI } from "./ExecutionAPI.ts";
import type { ExecutionService } from "../application/ExecutionService.ts";
import { FocusAPI } from "./FocusAPI.ts";
import type { FocusService } from "../application/FocusService.ts";

declare module "hono" {
    interface ContextVariableMap {
        assistantToken: AuthorizedAccess | null;
    }
}

export class WorkspaceAPI {
    readonly router = new Hono();

    constructor(service: WorkspaceService, auth: OwnerAuth, planning: PlanningService, focus: FocusService, execution: ExecutionService, customFields: CustomFieldService, review: ReviewService, access: AccessService, timeBlocks: TimeBlockService, comparison: DailyComparisonService, personalDaily: PersonalDailyService, awareness: AwarenessService, bottlenecks: BottleneckService) {
        this.router.use("*", async (context, next) => {
            const request = context.req.raw;
            if (!["GET", "HEAD", "OPTIONS"].includes(request.method) &&
                request.headers.get("Origin") !== new URL(request.url).origin &&
                !(request.headers.has("Authorization") && AccessPolicy.isAssistantWrite(request))) {
                return context.json({ message: "Origin rejected" }, 403);
            }
            await next();
            context.header("Cache-Control", "no-store");
        });
        this.router.get("/internal/assistant-identity", async context => {
            const identity = await access.identify(context.req.header("Authorization") ?? null);
            if (!identity) {
                return context.json({ message: "Authentication required" }, 401);
            }
            return context.json(identity);
        });
        this.router.all("/api/auth/*", context => auth.handle(context.req.raw));
        this.router.use("/api/v1/*", async (context, next) => {
            const request = context.req.raw;
            const usesToken = request.headers.has("Authorization");
            const token = usesToken ? await access.authorize(request) : null;
            const authenticated = usesToken ? token !== null : await auth.isAuthenticated(request);
            if (!authenticated) {
                return context.json({ message: "Authentication required" }, 401);
            }
            context.set("assistantToken", token);
            await next();

            if (token && context.res.ok && context.res.headers.get("Content-Type")?.includes("application/json")) {
                const response = context.res;
                const data = AccessPolicy.project(await response.json(), token.scopes);
                const headers = new Headers(response.headers);
                headers.delete("Content-Length");
                context.res = new Response(JSON.stringify(data), { status: response.status, headers });
            }
        });

        const routes = new APIRoutes(this.router);
        const spacePath = "/api/v1/spaces/:spaceId";
        const spaceIdSchema = z.coerce.number().int().positive();
        routes.get(spacePath + "/compasses", { summary: "List compasses", response: z.array(R.compass) }, context => context.json(service.listCompasses(spaceIdSchema.parse(context.req.param("spaceId")))));
        routes.put(spacePath + "/compasses/:id", { summary: "Update compass", response: R.compass, body: compassSchema }, async context => context.json(
            service.updateCompass(spaceIdSchema.parse(context.req.param("spaceId")), z.coerce.number().int().positive().parse(context.req.param("id")), await context.req.json())));
        routes.get(spacePath + "/daily-entries/:date", { summary: "Read daily entry", response: R.daily }, context => context.json(service.readDaily(spaceIdSchema.parse(context.req.param("spaceId")), context.req.param("date"))));
        routes.get(spacePath + "/daily-entries", { summary: "List daily entries (exclusive end date)", response: z.array(R.dailyIndex), query: APIQueries.daily }, context => {
            const query = APIQueries.daily.parse(context.req.query());
            return context.json(service.listDaily(spaceIdSchema.parse(context.req.param("spaceId")), query.from, query.to, query.limit));
        });

        PlanningAPI.register(routes, planning);
        BottleneckAPI.register(routes, bottlenecks);
        FocusAPI.register(routes, focus);
        ExecutionAPI.register(routes, execution, focus);
        CustomFieldAPI.register(routes, customFields);
        ReviewAPI.register(routes, review);
        AccessAPI.register(routes, access);
        TimeBlockAPI.register(routes, timeBlocks);
        DailyComparisonAPI.register(routes, comparison);
        PersonalDailyAPI.register(routes, personalDaily, timeBlocks, comparison, planning, focus);
        AwarenessAPI.register(routes, awareness);

        this.router.get("/api/openapi.json", context => context.json(routes.document()));

        this.router.onError((error, context) => {
            if (error instanceof ZodError || error instanceof SyntaxError) {
                return context.json({ message: "Invalid input" }, 400);
            }

            if (error instanceof AwarenessPickLimit) {
                return context.json({ message: error.message }, 400);
            }

            if (error instanceof BottleneckMissing) {
                return context.json({ message: error.message, periods: error.periods }, 422);
            }

            if (error instanceof EditConflict || error instanceof CheckpointConflict || error instanceof TimePlanConflict || error instanceof GoalUpdateConflict || error instanceof PersonalDailyConflict || error instanceof ExecutionConflict) {
                return context.json({ message: error.message }, 409);
            }

            if (error instanceof GoalUpdateForbidden || error instanceof PersonalTimeForbidden) {
                return context.json({ message: error.message }, 403);
            }

            if (error instanceof RangeError) {
                return context.json({ message: "Resource not found" }, 404);
            }
            console.error("Workspace request failed", error.name);
            return context.json({ message: "Internal error" }, 500);
        });
    }
}
