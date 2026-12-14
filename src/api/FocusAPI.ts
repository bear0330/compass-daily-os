import { Hono } from "hono";
import { z } from "zod";
import { FocusService } from "../application/FocusService.ts";

export class FocusAPI {
    static register(router: Hono, service: FocusService) {
        const id = z.coerce.number().int().positive();
        const root = "/api/v1/spaces/:spaceId";

        router.get(root + "/daily-focus/:date", context => context.json(service.read(id.parse(context.req.param("spaceId")), context.req.param("date"))));
        router.put(root + "/daily-focus/:date", async context => context.json(service.save(id.parse(context.req.param("spaceId")), context.req.param("date"), await context.req.json())));
        router.post(root + "/check-ins", async context => context.json(service.checkIn(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
    }
}
