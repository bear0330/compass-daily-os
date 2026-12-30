import { APIQueries } from "./APIQueries.ts";
import { APIRoutes } from "./APIRoutes.ts";
import { APIResponses as R } from "./APIResponses.ts";
import { awarenessThemeSchema } from "../shared/AwarenessContracts.ts";
import { reviewUpdateSchema } from "../shared/ReviewContracts.ts";
import { z } from "zod";
import { ReviewService } from "../application/ReviewService.ts";

export class ReviewAPI {
    static register(router: APIRoutes, service: ReviewService) {
        const id = z.coerce.number().int().positive();
        const query = APIQueries.review;
        const root = "/api/v1/spaces/:spaceId";

        const personal = "/api/v1/personal";
        router.get(personal + "/period-reviews", { summary: "Read the owner's review across all spaces", response: R.review, query }, context => {
            const value = query.parse(context.req.query());
            return context.json(service.summaryPersonal(value.period, value.date));
        });
        router.put(personal + "/period-reviews", { summary: "Save the owner's personal period review", response: R.reviewNote, body: reviewUpdateSchema }, async context => context.json(service.save(null, await context.req.json())));
        router.get(personal + "/exports", { summary: "Export the owner's personal and space data for a period", response: z.object({ formatVersion: z.number(), exportedAt: R.timestamp, from: R.date, to: R.date, days: z.array(z.unknown()), awarenessThemes: z.array(awarenessThemeSchema), reviews: z.array(R.reviewNote), spaces: z.array(R.spaceExport) }), query }, context => {
            const value = query.parse(context.req.query());
            return context.json(service.exportPersonal(value.period, value.date));
        });

        router.get(root + "/period-reviews", { summary: "Read period review", response: R.review, query: query }, context => {
            const value = query.parse(context.req.query());
            return context.json(service.summary(id.parse(context.req.param("spaceId")), value.period, value.date));
        });
        router.put(root + "/period-reviews", { summary: "Save review", response: R.reviewNote, body: reviewUpdateSchema }, async context => context.json(service.save(id.parse(context.req.param("spaceId")), await context.req.json())));
        router.get(root + "/exports", { summary: "Export private space data", response: R.spaceExport, query: query }, context => {
            const value = query.parse(context.req.query());
            return context.json(service.exportSpace(id.parse(context.req.param("spaceId")), value.period, value.date));
        });
    }
}
