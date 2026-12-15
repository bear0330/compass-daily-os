import { APIRoutes } from "./APIRoutes.ts";
import { APIResponses as R } from "./APIResponses.ts";
import { assignmentsSchema, fieldInputSchema, fieldSetInputSchema, fieldSetSchema } from "../shared/CustomFieldContracts.ts";
import { z } from "zod";
import { CustomFieldService } from "../application/CustomFieldService.ts";

export class CustomFieldAPI {
    static register(router: APIRoutes, service: CustomFieldService) {
        const id = z.coerce.number().int().positive();
        const root = "/api/v1/custom-field-sets";
        const space = "/api/v1/spaces/:spaceId/custom-fields";

        router.get(root, { summary: "List field sets", response: z.array(fieldSetSchema) }, context => context.json(service.list()));
        router.post(root, { summary: "Create field set", response: fieldSetSchema, body: fieldSetInputSchema, status: 201 }, async context => context.json(service.saveSet(await context.req.json()), 201));
        router.put(root + "/:id", { summary: "Update field set", response: fieldSetSchema, body: fieldSetInputSchema }, async context => context.json(service.saveSet(await context.req.json(), id.parse(context.req.param("id")))));
        router.delete(root + "/:id", { summary: "Archive field set", response: R.identifier }, context => context.json(service.archiveSet(id.parse(context.req.param("id")))));
        router.post(root + "/:setId/fields", { summary: "Create field", response: fieldSetSchema, body: fieldInputSchema, status: 201 }, async context => context.json(service.saveField(id.parse(context.req.param("setId")), await context.req.json()), 201));
        router.put(root + "/:setId/fields/:id", { summary: "Update field", response: fieldSetSchema, body: fieldInputSchema }, async context => context.json(service.saveField(id.parse(context.req.param("setId")), await context.req.json(), id.parse(context.req.param("id")))));
        router.delete(root + "/:setId/fields/:id", { summary: "Archive field", response: R.identifier }, context => context.json(service.archiveField(id.parse(context.req.param("setId")), id.parse(context.req.param("id")))));
        router.get(space, { summary: "Read space field assignments", response: assignmentsSchema }, context => context.json(service.readSpace(id.parse(context.req.param("spaceId")))));
        router.put(space, { summary: "Save space field assignments", response: assignmentsSchema, body: assignmentsSchema }, async context => context.json(service.saveSpace(id.parse(context.req.param("spaceId")), await context.req.json())));
    }
}
