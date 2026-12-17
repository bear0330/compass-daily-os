import { APIRoutes } from "./APIRoutes.ts";
import { APIResponses as R } from "./APIResponses.ts";
import { accessInputSchema, fullAccessUpdateSchema } from "../shared/AccessContracts.ts";
import { z } from "zod";
import { AccessService } from "../application/AccessService.ts";

export class AccessAPI {
    static register(router: APIRoutes, service: AccessService) {
        const root = "/api/v1/access-tokens";
        router.get(root, { summary: "List access tokens", response: z.array(R.token) }, context => context.json(service.list()));
        router.post(root, { summary: "Issue access token", response: R.issuedToken, body: accessInputSchema, status: 201 }, async context => context.json(await service.create(await context.req.json()), 201));
        router.put(root + "/:id/full-access", { summary: "Change an active token's full assistant access mode", body: fullAccessUpdateSchema, response: R.token }, async context => context.json(service.setFullAccess(z.coerce.number().int().positive().parse(context.req.param("id")), await context.req.json())));
        router.delete(root + "/:id", { summary: "Revoke access token", response: R.token }, context => context.json(service.revoke(z.coerce.number().int().positive().parse(context.req.param("id")))));
    }
}
