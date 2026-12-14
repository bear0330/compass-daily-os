import { Hono } from "hono";
import { z } from "zod";
import { PlanningService } from "../application/PlanningService.ts";

export class PlanningAPI {
    static register(router: Hono, service: PlanningService) {
        const id = z.coerce.number().int().positive();
        const root = "/api/v1/spaces";
        const space = root + "/:spaceId";

        router.get(root, context => context.json(service.listSpaces()));
        router.post(root, async context => context.json(service.createSpace(await context.req.json()), 201));
        router.post(space + "/dimensions", async context => context.json(service.createDimension(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.put(space + "/dimensions/:id", async context => context.json(service.updateDimension(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")), await context.req.json())));
        router.delete(space + "/dimensions/:id", context => context.json(service.archiveDimension(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")))));
        router.post(space + "/labels", async context => context.json(service.createLabel(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.put(space + "/labels/:id", async context => context.json(service.updateLabel(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")), await context.req.json())));
        router.delete(space + "/labels/:id", context => context.json(service.archiveLabel(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")))));
        router.post(space + "/objectives", context => context.json(service.allocateGoal(id.parse(context.req.param("spaceId"))), 201));
        router.get(space + "/planning-draft", context => context.json(service.read(id.parse(context.req.param("spaceId")))));
        router.get(space + "/objectives", context => context.json(service.read(id.parse(context.req.param("spaceId")), false)));
        router.put(space + "/planning-draft", async context => context.json(service.save(id.parse(context.req.param("spaceId")), await context.req.json(), false)));
        router.post(space + "/planning-publications", async context => context.json(service.save(id.parse(context.req.param("spaceId")), await context.req.json(), true)));
        router.post(space + "/planning-draft/restorations", async context => context.json(service.restore(id.parse(context.req.param("spaceId")), await context.req.json())));
        router.get(space + "/plan-versions/:id", context => context.json(service.readVersion(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")))));
    }
}
