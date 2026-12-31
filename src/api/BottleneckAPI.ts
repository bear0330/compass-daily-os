import { z } from "zod";
import type { BottleneckService } from "../application/BottleneckService.ts";
import { bottleneckSchema, bottleneckUpdateSchema } from "../shared/BottleneckContracts.ts";
import { draftSchema } from "../shared/PlanningContracts.ts";
import { APIQueries } from "./APIQueries.ts";
import { APIResponses as R } from "./APIResponses.ts";
import { APIRoutes } from "./APIRoutes.ts";

export class BottleneckAPI {
    static register(router: APIRoutes, service: BottleneckService) {
        const id = APIQueries.id;
        const root = "/api/v1/spaces/:spaceId";

        router.get(root + "/bottlenecks", { summary: "List a space's monthly and weekly bottlenecks from the earliest period", response: z.array(bottleneckSchema) }, context => context.json(service.list(id.parse(context.req.param("spaceId")))));
        router.put(root + "/bottlenecks", { summary: "Save the bottleneck of one month or week", response: bottleneckSchema, body: bottleneckUpdateSchema }, async context => context.json(service.save(id.parse(context.req.param("spaceId")), await context.req.json())));
        router.post(root + "/planning-publications", { summary: "Publish plan; HTTP 422 lists the periods that need a bottleneck first", response: R.planning, body: draftSchema }, async context => context.json(service.publishPlan(id.parse(context.req.param("spaceId")), await context.req.json())));
    }
}
