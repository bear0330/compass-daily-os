import { Hono } from "hono";
import { z } from "zod";
import { FocusService } from "../application/FocusService.ts";

export class FocusAPI {
    static register(router: Hono, service: FocusService) {
        const id = z.coerce.number().int().positive();
        const root = "/api/v1/spaces/:spaceId";

        router.get(root + "/daily-focus/:date", context => context.json(service.read(id.parse(context.req.param("spaceId")), context.req.param("date"))));
        router.put(root + "/daily-focus/:date", async context => context.json(service.save(id.parse(context.req.param("spaceId")), context.req.param("date"), await context.req.json())));
        router.get(root + "/checkpoints", context => {
            const query = z.object({ from: z.iso.date(), to: z.iso.date() }).refine(value => value.from <= value.to).parse(context.req.query());
            return context.json(service.listCheckpoints(id.parse(context.req.param("spaceId")), query.from, query.to));
        });
        router.get(root + "/resume-points", context => context.json(service.listResumePoints(id.parse(context.req.param("spaceId")))));
        router.post(root + "/resume-points", async context => context.json(service.createResumePoint(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
        router.put(root + "/resume-points/:id/resumption", context => context.json(service.resume(id.parse(context.req.param("spaceId")), id.parse(context.req.param("id")))));
        router.post(root + "/check-ins", async context => context.json(service.checkIn(id.parse(context.req.param("spaceId")), await context.req.json()), 201));
    }
}
