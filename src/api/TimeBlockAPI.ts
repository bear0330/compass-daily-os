import { z } from "zod";
import { APIRoutes } from "./APIRoutes.ts";
import { APIQueries } from "./APIQueries.ts";
import { APIResponses as R } from "./APIResponses.ts";
import { timeBlockInputSchema, timeBlockSchema, timePlanUpdateSchema } from "../shared/TimeBlockContracts.ts";
import { TimeBlockService } from "../application/TimeBlockService.ts";

export class TimeBlockAPI {
    static register(router: APIRoutes, service: TimeBlockService) {
        const root = "/api/v1/spaces/:spaceId/time-blocks/:date";
        const id = APIQueries.id;

        router.get(root, { summary: "Read daily PDCA P time allocation in Taipei local minutes", response: z.array(timeBlockSchema) }, context => context.json(service.list(id.parse(context.req.param("spaceId")), context.req.param("date"))));
        router.put(root, { summary: "Atomically update daily time allocation against the last read snapshot; omitted blocks are preserved", body: timePlanUpdateSchema, response: z.array(timeBlockSchema) }, async context => context.json(service.updatePlan(id.parse(context.req.param("spaceId")), context.req.param("date"), await context.req.json())));

        router.post(root, { summary: "Create planned time block", body: timeBlockInputSchema, response: timeBlockSchema, status: 201 }, async context => context.json(service.save(id.parse(context.req.param("spaceId")), context.req.param("date"), await context.req.json()), 201));
        router.put(root + "/:id", { summary: "Move or edit planned time block", body: timeBlockInputSchema, response: timeBlockSchema }, async context => context.json(service.save(id.parse(context.req.param("spaceId")), context.req.param("date"), await context.req.json(), id.parse(context.req.param("id")))));
        router.delete(root + "/:id", { summary: "Remove planned time block", response: R.identifier }, context => context.json(service.remove(id.parse(context.req.param("spaceId")), context.req.param("date"), id.parse(context.req.param("id")))));
    }
}
