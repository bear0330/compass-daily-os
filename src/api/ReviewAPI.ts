import { Hono } from "hono";
import { z } from "zod";
import { ReviewPeriod } from "../shared/ReviewContracts.ts";
import { ReviewService } from "../application/ReviewService.ts";

export class ReviewAPI {
    static register(router: Hono, service: ReviewService) {
        const id = z.coerce.number().int().positive();
        const query = z.object({ period: z.coerce.number().pipe(z.enum(ReviewPeriod)), date: z.iso.date() });
        const root = "/api/v1/spaces/:spaceId";

        router.get(root + "/period-reviews", context => {
            const value = query.parse(context.req.query());
            return context.json(service.summary(id.parse(context.req.param("spaceId")), value.period, value.date));
        });
        router.put(root + "/period-reviews", async context => context.json(service.save(id.parse(context.req.param("spaceId")), await context.req.json())));
        router.get(root + "/exports", context => {
            const value = query.parse(context.req.query());
            return context.json(service.exportSpace(id.parse(context.req.param("spaceId")), value.period, value.date));
        });
    }
}
