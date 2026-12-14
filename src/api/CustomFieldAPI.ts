import { Hono } from "hono";
import { z } from "zod";
import { CustomFieldService } from "../application/CustomFieldService.ts";

export class CustomFieldAPI {
    static register(router: Hono, service: CustomFieldService) {
        const id = z.coerce.number().int().positive();
        const root = "/api/v1/custom-field-sets";
        const space = "/api/v1/spaces/:spaceId/custom-fields";

        router.get(root, context => context.json(service.list()));
        router.post(root, async context => context.json(service.saveSet(await context.req.json()), 201));
        router.put(root + "/:id", async context => context.json(service.saveSet(await context.req.json(), id.parse(context.req.param("id")))));
        router.delete(root + "/:id", context => context.json(service.archiveSet(id.parse(context.req.param("id")))));
        router.post(root + "/:setId/fields", async context => context.json(service.saveField(id.parse(context.req.param("setId")), await context.req.json()), 201));
        router.put(root + "/:setId/fields/:id", async context => context.json(service.saveField(id.parse(context.req.param("setId")), await context.req.json(), id.parse(context.req.param("id")))));
        router.delete(root + "/:setId/fields/:id", context => context.json(service.archiveField(id.parse(context.req.param("setId")), id.parse(context.req.param("id")))));
        router.get(space, context => context.json(service.readSpace(id.parse(context.req.param("spaceId")))));
        router.put(space, async context => context.json(service.saveSpace(id.parse(context.req.param("spaceId")), await context.req.json())));
    }
}
