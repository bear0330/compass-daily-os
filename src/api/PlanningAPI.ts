import { AccessScope } from "../shared/AccessContracts.ts";
import { APIRoutes } from "./APIRoutes.ts";
import { APIResponses as R } from "./APIResponses.ts";
import { spaceInputSchema, dimensionInputSchema, labelInputSchema, draftSchema, restorationSchema, quickGoalSchema, goalUpdateSchema } from "../shared/PlanningContracts.ts";
import { horizonSchema, horizonUpdateSchema } from "../shared/HorizonContracts.ts";
import { z } from "zod";
import { PlanningService } from "../application/PlanningService.ts";

export class PlanningAPI {
    static register(router: APIRoutes, service: PlanningService) {
        const id = z.coerce.number().int().positive();
        const root = "/api/v1/spaces";
        const space = root + "/:spaceId";

        router.get(root, { summary: "List spaces", response: z.array(R.space) }, context => context.json(service.listSpaces()));
        router.post(root, { summary: "Create space", response: R.space, body: spaceInputSchema, status: 201 }, async context => context.json(service.createSpace(await context.req.json()), 201));
        router.put(space, { summary: "Rename a management space", response: R.space, body: spaceInputSchema.pick({ name: true }) }, async context => context.json(service.renameSpace(id.parse(context.req.param("spaceId")), await context.req.json())));
        router.post(space + "/dimensions", { summary: "Create dimension", response: R.dimension, body: dimensionInputSchema, status: 201 }, async context => context.json(service.createDimension(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.put(space + "/dimensions/:id", { summary: "Update dimension", response: R.dimension, body: dimensionInputSchema }, async context => context.json(service.updateDimension(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")), await context.req.json())));
        router.delete(space + "/dimensions/:id", { summary: "Archive dimension", response: R.identifier }, context => context.json(service.archiveDimension(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")))));
        router.post(space + "/labels", { summary: "Create label", response: R.label, body: labelInputSchema, status: 201 }, async context => context.json(service.createLabel(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.put(space + "/labels/:id", { summary: "Update label", response: R.label, body: labelInputSchema }, async context => context.json(service.updateLabel(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")), await context.req.json())));
        router.delete(space + "/labels/:id", { summary: "Archive label", response: R.identifier }, context => context.json(service.archiveLabel(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")))));
        router.post(space + "/objectives", { summary: "Allocate objective ID", response: R.identifier, status: 201 }, context => context.json(service.allocateGoal(id.parse(context.req.param("spaceId"))), 201));
        router.post(space + "/daily-objectives", { summary: "Publish one daily objective while preserving the draft", response: R.goal, body: quickGoalSchema, status: 201 }, async context => context.json(service.createDailyGoal(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.get(space + "/planning-draft", { summary: "Read planning draft", response: R.planning }, context => context.json(service.read(id.parse(context.req.param("spaceId")))));
        router.get(space + "/objectives", { summary: "Read published objectives", response: R.planning }, context => context.json(service.read(id.parse(context.req.param("spaceId")), false)));
        router.put(space + "/objectives/:id", { summary: "Update selected fields of an existing published objective", response: R.planning, body: goalUpdateSchema }, async context => {
            const token = context.get("assistantToken");
            const allowCustomFields = !token || token.scopes.includes(AccessScope.CustomFields);

            return context.json(service.updateGoal(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")), await context.req.json(), allowCustomFields));
        });
        router.get(space + "/horizon", { summary: "Read the fixed seven-year horizon", response: R.horizon }, context => context.json(service.readHorizon(id.parse(context.req.param("spaceId")))));
        router.put(space + "/horizon", { summary: "Set the fixed seven-year horizon", response: horizonSchema, body: horizonUpdateSchema }, async context => context.json(service.saveHorizon(id.parse(context.req.param("spaceId")), await context.req.json())));
        router.put(space + "/planning-draft", { summary: "Save draft", response: R.planning, body: draftSchema }, async context => context.json(service.save(id.parse(context.req.param("spaceId")), await context.req.json(), false)));
        router.post(space + "/planning-publications", { summary: "Publish plan", response: R.planning, body: draftSchema }, async context => context.json(service.save(id.parse(context.req.param("spaceId")), await context.req.json(), true)));
        router.post(space + "/planning-draft/restorations", { summary: "Restore version as draft", response: R.planning, body: restorationSchema }, async context => context.json(service.restore(id.parse(context.req.param("spaceId")), await context.req.json())));
        router.get(space + "/plan-versions/:id", { summary: "Read plan version", response: R.versionSnapshot }, context => context.json(service.readVersion(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")))));
    }
}
