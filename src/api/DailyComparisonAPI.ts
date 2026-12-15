import { APIRoutes } from "./APIRoutes.ts";
import { APIQueries } from "./APIQueries.ts";
import { dailyComparisonSchema } from "../shared/DailyComparisonContracts.ts";
import { DailyComparisonService } from "../application/DailyComparisonService.ts";

export class DailyComparisonAPI {
    static register(router: APIRoutes, service: DailyComparisonService) {
        router.get("/api/v1/spaces/:spaceId/daily-comparison/:date", { summary: "Compare planned time blocks with recorded daily execution without duplicating events", response: dailyComparisonSchema }, context => context.json(
            service.read(APIQueries.id.parse(context.req.param("spaceId")), context.req.param("date"))));
    }
}
