import { Hono } from "hono";
import { z } from "zod";
import { AccessService } from "../application/AccessService.ts";

export class AccessAPI {
    static register(router: Hono, service: AccessService) {
        const root = "/api/v1/access-tokens";
        router.get(root, context => context.json(service.list()));
        router.post(root, async context => context.json(await service.create(await context.req.json()), 201));
        router.delete(root + "/:id", context => context.json(service.revoke(z.coerce.number().int().positive().parse(context.req.param("id")))));
    }
}
