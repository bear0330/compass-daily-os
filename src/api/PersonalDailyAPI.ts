import { z } from "zod";
import { APIRoutes } from "./APIRoutes.ts";
import { APIQueries } from "./APIQueries.ts";
import { APIResponses } from "./APIResponses.ts";
import { personalDailyStateSchema, personalDailyUpdateSchema } from "../shared/PersonalDailyContracts.ts";
import { personalTimeBlockInputSchema, personalTimeBlockSchema } from "../shared/TimeBlockContracts.ts";
import { dailyComparisonSchema } from "../shared/DailyComparisonContracts.ts";
import type { PersonalDailyService } from "../application/PersonalDailyService.ts";
import type { TimeBlockService } from "../application/TimeBlockService.ts";
import type { DailyComparisonService } from "../application/DailyComparisonService.ts";
import type { PlanningService } from "../application/PlanningService.ts";

export class PersonalDailyAPI {
    static register(routes: APIRoutes, daily: PersonalDailyService, timeBlocks: TimeBlockService, comparison: DailyComparisonService, planning: PlanningService) {
        const root = "/api/v1/personal";
        const entry = root + "/daily-entries/:date";
        const blocks = root + "/time-blocks/:date";
        const id = APIQueries.id;

        routes.get(root + "/daily-entries", { summary: "List dates with personal or space activity", response: z.array(z.object({ date: z.iso.date() })), query: APIQueries.daily }, context => {
            const query = APIQueries.daily.parse(context.req.query());
            return context.json(daily.list(query.from, query.to, query.limit));
        });

        routes.get(entry, { summary: "Read the owner's shared daily entry", response: personalDailyStateSchema }, context => context.json(daily.read(context.req.param("date"))));
        routes.put(entry, { summary: "Save shared daily entry with revision and migration resolution", body: personalDailyUpdateSchema, response: personalDailyStateSchema }, async context => context.json(daily.save(context.req.param("date"), await context.req.json())));

        routes.get(blocks, { summary: "Read the owner's unified timeline", response: z.array(personalTimeBlockSchema) }, context => context.json(timeBlocks.listPersonal(context.req.param("date"))));
        routes.post(blocks, { summary: "Create a shared or space-linked time block", body: personalTimeBlockInputSchema, response: personalTimeBlockSchema, status: 201 }, async context => context.json(timeBlocks.savePersonal(context.req.param("date"), await context.req.json()), 201));
        routes.put(blocks + "/:id", { summary: "Edit a unified time block", body: personalTimeBlockInputSchema, response: personalTimeBlockSchema }, async context => context.json(timeBlocks.savePersonal(context.req.param("date"), await context.req.json(), id.parse(context.req.param("id")))));
        routes.delete(blocks + "/:id", { summary: "Remove a unified time block", response: APIResponses.identifier }, context => context.json(timeBlocks.removePersonal(context.req.param("date"), id.parse(context.req.param("id")))));

        routes.get(root + "/daily-comparison/:date", { summary: "Compare planned and actual work across all spaces", response: dailyComparisonSchema }, context => context.json(comparison.readPersonal(context.req.param("date"), planning.listSpaces().map(space => space.id))));
    }
}
