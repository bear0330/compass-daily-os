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

export class WorkspaceAPI {
    readonly router = new Hono();

    constructor(service: WorkspaceService, auth: OwnerAuth, planning: PlanningService, focus: FocusService, execution: ExecutionService, customFields: CustomFieldService, review: ReviewService, access: AccessService) {
        this.router.use("*", async (context, next) => {
            const request = context.req.raw;
            if (!["GET", "HEAD", "OPTIONS"].includes(request.method) &&
                request.headers.get("Origin") !== new URL(request.url).origin) {
                return context.json({ message: "Origin rejected" }, 403);
            }
            await next();
            context.header("Cache-Control", "no-store");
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
            await next();
            if (token && context.res.ok && context.res.headers.get("Content-Type")?.includes("application/json")) {
                const response = context.res;
                const data = AccessPolicy.project(await response.json(), token.scopes);
                const headers = new Headers(response.headers);
                headers.delete("Content-Length");
                context.res = new Response(JSON.stringify(data), { status: response.status, headers });
            }
        });

        const spacePath = "/api/v1/spaces/:spaceId";
        const spaceIdSchema = z.coerce.number().int().positive();
        this.router.get(spacePath + "/compasses", context => context.json(service.listCompasses(spaceIdSchema.parse(context.req.param("spaceId")))));
        this.router.put(spacePath + "/compasses/:id", async context => context.json(
            service.updateCompass(spaceIdSchema.parse(context.req.param("spaceId")), z.coerce.number().int().positive().parse(context.req.param("id")), await context.req.json())));
        this.router.get(spacePath + "/daily-entries/:date", context => context.json(service.readDaily(spaceIdSchema.parse(context.req.param("spaceId")), context.req.param("date"))));
        this.router.put(spacePath + "/daily-entries/:date", async context => context.json(
            service.saveDaily(spaceIdSchema.parse(context.req.param("spaceId")), context.req.param("date"), await context.req.json())));
        this.router.get(spacePath + "/daily-entries", context => {
            const query = z.object({ from: z.iso.date(), to: z.iso.date(), limit: z.coerce.number().int().min(1).max(366).default(100) })
                .refine(value => value.from < value.to, { message: "Invalid date range" }).parse(context.req.query());
            return context.json(service.listDaily(spaceIdSchema.parse(context.req.param("spaceId")), query.from, query.to, query.limit));
        });

        PlanningAPI.register(this.router, planning);
        FocusAPI.register(this.router, focus);
        ExecutionAPI.register(this.router, execution);
        CustomFieldAPI.register(this.router, customFields);
        ReviewAPI.register(this.router, review);
        AccessAPI.register(this.router, access);

        this.router.onError((error, context) => {
            if (error instanceof ZodError || error instanceof SyntaxError) {
                return context.json({ message: "Invalid input" }, 400);
            }
            if (error instanceof RangeError) {
                return context.json({ message: "Resource not found" }, 404);
            }
            console.error("Workspace request failed", error.name);
            return context.json({ message: "Internal error" }, 500);
        });
    }
}
