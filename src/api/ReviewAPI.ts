import { APIQueries } from "./APIQueries.ts";
import { APIRoutes } from "./APIRoutes.ts";
import { APIResponses as R } from "./APIResponses.ts";
import { reviewInputSchema } from "../shared/ReviewContracts.ts";
import { z } from "zod";
import { ReviewService } from "../application/ReviewService.ts";

export class ReviewAPI {
    static register(router: APIRoutes, service: ReviewService) {
        const id = z.coerce.number().int().positive();
        const query = APIQueries.review;
        const root = "/api/v1/spaces/:spaceId";

        router.get(root + "/period-reviews", { summary: "Read period review", response: R.review, query: query }, context => {
            const value = query.parse(context.req.query());
            return context.json(service.summary(id.parse(context.req.param("spaceId")), value.period, value.date));
        });
        router.put(root + "/period-reviews", { summary: "Save review", response: R.reviewNote, body: reviewInputSchema }, async context => context.json(service.save(id.parse(context.req.param("spaceId")), await context.req.json())));
        router.get(root + "/exports", { summary: "Export private space data", response: R.spaceExport, query: query }, context => {
            const value = query.parse(context.req.query());
            return context.json(service.exportSpace(id.parse(context.req.param("spaceId")), value.period, value.date));
        });
    }
}
