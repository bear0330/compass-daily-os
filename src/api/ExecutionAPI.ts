import { APIRoutes } from "./APIRoutes.ts";
import { APIResponses as R } from "./APIResponses.ts";
import { metricInputSchema, compassGoalInputSchema, compassExecutionSchema, executionInputSchema } from "../shared/ExecutionContracts.ts";
import { z } from "zod";
import { ExecutionService } from "../application/ExecutionService.ts";

export class ExecutionAPI {
    static register(router: APIRoutes, service: ExecutionService) {
        const id = z.coerce.number().int().positive();
        const date = z.iso.date();
        const root = "/api/v1/spaces/:spaceId";

        router.get(root + "/metrics", { summary: "List metrics", response: z.array(R.metric) }, context => context.json(service.metrics(id.parse(context.req.param("spaceId")))));
        router.post(root + "/metrics", { summary: "Create metric", response: R.metric, body: metricInputSchema, status: 201 }, async context => context.json(service.createMetric(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.get(root + "/compass-goals", { summary: "Read compass objective links", response: z.array(R.compassGoal), query: z.object({ date }) }, context => context.json(service.compassGoals(id.parse(context.req.param("spaceId")), date.parse(context.req.query("date")))));
        router.post(root + "/compass-goals", { summary: "Link objective to compass", response: R.compassGoal, body: compassGoalInputSchema, status: 201 }, async context => context.json(service.linkCompassGoal(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.delete(root + "/compass-goals/:id", { summary: "Unlink objective", response: R.identifier }, context => context.json(service.unlinkCompassGoal(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")))));
        router.post(root + "/compass-executions", { summary: "Link existing execution", response: R.identifier, body: compassExecutionSchema, status: 201 }, async context => context.json(service.linkCompassExecution(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.delete(root + "/compass-executions/:itemId/:executionId", { summary: "Unlink execution", response: R.compassExecution }, context => context.json(service.unlinkCompassExecution(id.parse(context.req.param("spaceId")), id.parse(context.req.param("itemId")), id.parse(context.req.param("executionId")))));
        router.get(root + "/execution-records", { summary: "List execution records (inclusive dates)", response: z.array(R.execution), query: z.object({ from: date, to: date, objective_id: id.optional() }) }, context => {
            const query = z.object({ from: date, to: date, objective_id: id.optional() }).refine(value => value.from <= value.to).parse(context.req.query());
            return context.json(service.list(id.parse(context.req.param("spaceId")), query.from, query.to, query.objective_id));
        });
        router.post(root + "/execution-records", { summary: "Create execution", response: R.execution, body: executionInputSchema, status: 201 }, async context => context.json(service.save(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.put(root + "/execution-records/:id", { summary: "Update execution", response: R.execution, body: executionInputSchema }, async context => context.json(service.save(id.parse(context.req.param("spaceId")), await context.req.json(), id.parse(context.req.param("id")))));
        router.delete(root + "/execution-records/:id", { summary: "Delete execution", response: R.identifier }, context => context.json(service.deleteExecution(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")))));
        router.get(root + "/execution-schedule", { summary: "Read scheduled objectives", response: z.array(R.goal), query: z.object({ date }) }, context => context.json(service.schedule(id.parse(context.req.param("spaceId")), date.parse(context.req.query("date")))));
        router.get(root + "/objectives/:id/achievement", { summary: "Evaluate achievement", response: z.array(R.achievement), query: z.object({ date, version_id: id.optional() }) }, context => context.json(service.achievement(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")), date.parse(context.req.query("date")), id.optional().parse(context.req.query("version_id")))));
    }
}
