import { actionWorkUpdateSchema, continuationCandidateSchema, continuationInputSchema } from "../shared/ActionContracts.ts";
import { APIQueries } from "./APIQueries.ts";
import { APIRoutes } from "./APIRoutes.ts";
import { APIResponses as R } from "./APIResponses.ts";
import { metricInputSchema, compassGoalInputSchema, compassExecutionSchema, executionInputSchema, executionUpdateSchema } from "../shared/ExecutionContracts.ts";
import { z } from "zod";
import { ExecutionService } from "../application/ExecutionService.ts";
import type { FocusService } from "../application/FocusService.ts";

export class ExecutionAPI {
    static register(router: APIRoutes, service: ExecutionService, focus: FocusService) {
        const id = APIQueries.id;
        const date = APIQueries.date;
        const root = "/api/v1/spaces/:spaceId";

        router.get(root + "/metrics", { summary: "List metrics", response: z.array(R.metric) }, context => context.json(service.metrics(id.parse(context.req.param("spaceId")))));
        router.post(root + "/metrics", { summary: "Create metric", response: R.metric, body: metricInputSchema, status: 201 }, async context => context.json(service.createMetric(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.get(root + "/compass-goals", { summary: "Read compass objective links", response: z.array(R.compassGoal), query: APIQueries.dateInput }, context => context.json(service.compassGoals(id.parse(context.req.param("spaceId")), date.parse(context.req.query("date")))));
        router.post(root + "/compass-goals", { summary: "Link objective to compass", response: R.compassGoal, body: compassGoalInputSchema, status: 201 }, async context => context.json(service.linkCompassGoal(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.delete(root + "/compass-goals/:id", { summary: "Unlink objective", response: R.identifier }, context => context.json(service.unlinkCompassGoal(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")))));
        router.post(root + "/compass-executions", { summary: "Link existing execution", response: R.identifier, body: compassExecutionSchema, status: 201 }, async context => context.json(service.linkCompassExecution(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.delete(root + "/compass-executions/:itemId/:executionId", { summary: "Unlink execution", response: R.compassExecution }, context => context.json(service.unlinkCompassExecution(id.parse(context.req.param("spaceId")), id.parse(context.req.param("itemId")), id.parse(context.req.param("executionId")))));
        router.get(root + "/action-continuations", { summary: "List unfinished actions from an earlier day", response: z.array(continuationCandidateSchema), query: z.object({ date, source_date: date }) }, context => context.json(service.continuations(id.parse(context.req.param("spaceId")), date.parse(context.req.query("date")), date.parse(context.req.query("source_date")))));
        router.post(root + "/action-continuations", { summary: "Continue selected unfinished actions", response: z.array(R.execution), body: continuationInputSchema, status: 201 }, async context => context.json(service.continueActions(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.put(root + "/execution-records/:id/work-state", { summary: "Update checklist work status, recovery context and optional execution content", response: R.execution, body: actionWorkUpdateSchema }, async context => context.json(service.actionWork(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")), await context.req.json())));
        router.put(root + "/objectives/:id/daily-action/:date", { summary: "Ensure one pending direct action for a published goal and date", response: R.execution }, context => context.json(service.ensureDirectAction(id.parse(context.req.param("spaceId")), date.parse(context.req.param("date")), id.parse(context.req.param("id")))));
        router.get(root + "/execution-records", { summary: "List execution records (inclusive dates)", response: z.array(R.execution), query: APIQueries.executions }, context => {
            const query = APIQueries.executions.parse(context.req.query());
            return context.json(service.list(id.parse(context.req.param("spaceId")), query.from, query.to, query.objective_id));
        });
        router.post(root + "/execution-records", { summary: "Create execution", response: R.execution, body: executionInputSchema, status: 201 }, async context => context.json(service.save(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.put(root + "/execution-records/:id", { summary: "Update execution", response: R.execution, body: executionInputSchema }, async context => context.json(service.save(id.parse(context.req.param("spaceId")), await context.req.json(), id.parse(context.req.param("id")))));
        router.put(root + "/execution-records/:id/changes", { summary: "Update specified execution fields with an expected snapshot", response: R.execution, body: executionUpdateSchema }, async context => context.json(service.update(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")), await context.req.json())));
        router.delete(root + "/execution-records/:id", { summary: "Delete execution", response: R.identifier }, context => context.json(service.deleteExecution(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")))));
        router.get(root + "/goal-choices", { summary: "Read owner goal choices for daily work", response: z.object({ plan: R.planning, ids: z.array(id), pendingRemoval: z.boolean() }), query: APIQueries.dateInput }, context => {
            const spaceId = id.parse(context.req.param("spaceId"));

            return context.json(service.goalChoices(spaceId, date.parse(context.req.query("date")), focus.listWorkStates(spaceId)));
        });
        router.get(root + "/execution-schedule", { summary: "Read scheduled objectives", response: z.array(R.goal), query: APIQueries.dateInput }, context => context.json(service.schedule(id.parse(context.req.param("spaceId")), date.parse(context.req.query("date")))));
        router.get(root + "/objectives/:id/achievement", { summary: "Evaluate achievement", response: z.array(R.achievement), query: APIQueries.achievement }, context => {
            const query = APIQueries.achievement.parse(context.req.query());
            return context.json(service.achievement(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")), query.date, query.version_id));
        });
    }
}
