import { Hono } from "hono";
import { z } from "zod";
import { ExecutionService } from "../application/ExecutionService.ts";

export class ExecutionAPI {
    static register(router: Hono, service: ExecutionService) {
        const id = z.coerce.number().int().positive();
        const date = z.iso.date();
        const root = "/api/v1/spaces/:spaceId";

        router.get(root + "/metrics", context => context.json(service.metrics(id.parse(context.req.param("spaceId")))));
        router.post(root + "/metrics", async context => context.json(service.createMetric(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.get(root + "/compass-goals", context => context.json(service.compassGoals(id.parse(context.req.param("spaceId")), date.parse(context.req.query("date")))));
        router.post(root + "/compass-goals", async context => context.json(service.linkCompassGoal(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.delete(root + "/compass-goals/:id", context => context.json(service.unlinkCompassGoal(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")))));
        router.post(root + "/compass-executions", async context => context.json(service.linkCompassExecution(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.delete(root + "/compass-executions/:itemId/:executionId", context => context.json(service.unlinkCompassExecution(id.parse(context.req.param("spaceId")), id.parse(context.req.param("itemId")), id.parse(context.req.param("executionId")))));
        router.get(root + "/execution-records", context => {
            const query = z.object({ from: date, to: date, objective_id: id.optional() }).refine(value => value.from <= value.to).parse(context.req.query());
            return context.json(service.list(id.parse(context.req.param("spaceId")), query.from, query.to, query.objective_id));
        });
        router.post(root + "/execution-records", async context => context.json(service.save(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.put(root + "/execution-records/:id", async context => context.json(service.save(id.parse(context.req.param("spaceId")), await context.req.json(), id.parse(context.req.param("id")))));
        router.delete(root + "/execution-records/:id", context => context.json(service.deleteExecution(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")))));
        router.get(root + "/execution-schedule", context => context.json(service.schedule(id.parse(context.req.param("spaceId")), date.parse(context.req.query("date")))));
        router.get(root + "/objectives/:id/achievement", context => context.json(service.achievement(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")), date.parse(context.req.query("date")), id.optional().parse(context.req.query("version_id")))));
    }
}
