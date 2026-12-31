import { APIQueries } from "./APIQueries.ts";
import { APIRoutes } from "./APIRoutes.ts";
import { APIResponses as R } from "./APIResponses.ts";
import { focusSchema, checkInSchema } from "../shared/PlanningContracts.ts";
import { checkpointScheduleSchema, resumeInputSchema, workStateInputSchema, workStateSchema } from "../shared/FocusContracts.ts";
import { bottleneckMarkSchema, focusDaySchema } from "../shared/BottleneckContracts.ts";
import { z } from "zod";
import { FocusService } from "../application/FocusService.ts";

export class FocusAPI {
    static register(router: APIRoutes, service: FocusService) {
        const id = APIQueries.id;
        const root = "/api/v1/spaces/:spaceId";

        const resolution = z.strictObject({ focusId: R.id, expectedIds: z.array(R.id).min(1) });
        router.put("/api/v1/personal/daily-focus/:date", { summary: "Resolve existing conflicting daily commitments", response: R.identifier, body: resolution }, async context => {
            const input = resolution.parse(await context.req.json());
            return context.json(service.resolvePersonal(context.req.param("date"), input.focusId, input.expectedIds));
        });

        router.get(root + "/daily-focus/:date", { summary: "Read daily focus and check-ins", response: R.focusState }, context => context.json(service.read(id.parse(context.req.param("spaceId")), context.req.param("date"))));
        router.put(root + "/daily-focus/:date", { summary: "Save daily focus", response: R.focus, body: focusSchema }, async context => context.json(service.save(id.parse(context.req.param("spaceId")), context.req.param("date"), await context.req.json())));
        router.delete(root + "/daily-focus/:date", { summary: "Clear daily focus and cancel pending checkpoints", response: R.identifier, query: z.object({ focus_id: id }) }, context => context.json(service.clear(id.parse(context.req.param("spaceId")), context.req.param("date"), id.parse(context.req.query("focus_id")))));

        router.put(root + "/daily-focus/:date/bottleneck", { summary: "Mark whether the day's core works on the current bottleneck", response: R.focus, body: bottleneckMarkSchema }, async context => context.json(service.markBottleneck(id.parse(context.req.param("spaceId")), R.date.parse(context.req.param("date")), await context.req.json())));
        router.get(root + "/focus-days", { summary: "List each day's core, its bottleneck mark and reported obstacles (inclusive dates)", response: z.array(focusDaySchema), query: APIQueries.range }, context => {
            const { from, to } = APIQueries.range.parse(context.req.query());
            return context.json(service.listDays(id.parse(context.req.param("spaceId")), from, to));
        });

        router.put(root + "/daily-focus/:date/checkpoint", { summary: "Schedule or replace the next checkpoint without changing the focus or recording a check-in", response: R.checkpoint, body: checkpointScheduleSchema }, async context => context.json(service.scheduleCheckpoint(id.parse(context.req.param("spaceId")), context.req.param("date"), await context.req.json(), context.get("assistantToken")?.id ?? null)));

        router.get(root + "/checkpoints", { summary: "List checkpoints (inclusive dates)", response: z.array(R.checkpoint), query: APIQueries.range }, context => {
            const query = APIQueries.range.parse(context.req.query());
            return context.json(service.listCheckpoints(id.parse(context.req.param("spaceId")), query.from, query.to));
        });
        router.get(root + "/work-states", { summary: "Read current objective work states or history", response: z.array(workStateSchema), query: z.object({ objective_id: id.optional() }) }, context => context.json(service.listWorkStates(id.parse(context.req.param("spaceId")), id.optional().parse(context.req.query("objective_id")))));
        router.put(root + "/objectives/:id/work-state", { summary: "Set objective work state", response: workStateSchema, body: workStateInputSchema }, async context => context.json(service.saveWorkState(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")), await context.req.json())));
        router.get(root + "/resume-points", { summary: "List resume points", response: z.array(R.resumePoint) }, context => context.json(service.listResumePoints(id.parse(context.req.param("spaceId")))));
        router.post(root + "/resume-points", { summary: "Create resume point", response: R.resumePoint, body: resumeInputSchema, status: 201 }, async context => context.json(service.createResumePoint(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.put(root + "/resume-points/:id/resumption", { summary: "Resume work", response: R.resumption }, context => context.json(service.resume(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")))));
        router.post(root + "/check-ins", { summary: "Record check-in", response: R.checkIn, body: checkInSchema, status: 201 }, async context => context.json(service.checkIn(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
    }
}
