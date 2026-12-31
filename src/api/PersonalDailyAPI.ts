import { z } from "zod";
import { APIRoutes } from "./APIRoutes.ts";
import { APIQueries } from "./APIQueries.ts";
import { APIResponses } from "./APIResponses.ts";
import { personalDailyStateSchema, personalDailyUpdateSchema, personalPDCAUpdateSchema, personalPDCAResultSchema } from "../shared/PersonalDailyContracts.ts";
import { personalTimeBlockInputSchema, personalTimeBlockSchema, personalTimePlanSchema, personalTimePlanUpdateSchema } from "../shared/TimeBlockContracts.ts";
import { dailyCheckSchema } from "../shared/BottleneckContracts.ts";
import { dailyComparisonSchema } from "../shared/DailyComparisonContracts.ts";
import type { PersonalDailyService } from "../application/PersonalDailyService.ts";
import type { TimeBlockService } from "../application/TimeBlockService.ts";
import type { DailyComparisonService } from "../application/DailyComparisonService.ts";
import { PersonalScope, AccessScope } from "../shared/AccessContracts.ts";
import type { PersonalDailyField } from "../shared/PersonalDailyContracts.ts";
import type { FocusService } from "../application/FocusService.ts";
import type { PlanningService } from "../application/PlanningService.ts";

export class PersonalDailyAPI {
    static register(routes: APIRoutes, daily: PersonalDailyService, timeBlocks: TimeBlockService, comparison: DailyComparisonService, planning: PlanningService, focus: FocusService) {
        const root = "/api/v1/personal";
        const entry = root + "/daily-entries/:date";
        const blocks = root + "/time-blocks/:date";
        const id = APIQueries.id;

        routes.get(root + "/authorized-spaces", { summary: "List the spaces authorized for this caller", response: z.array(APIResponses.space) }, context => {
            const token = context.get("assistantToken");
            return context.json(planning.listSpaces().filter(space => !token || token.grants.some(grant => grant.spaceId === space.id)));
        });
        routes.get(root + "/time-plan/:date", { summary: "Read the unified plan with unauthorized blocks redacted", response: personalTimePlanSchema }, context => context.json(timeBlocks.readPersonalPlan(context.req.param("date"), context.get("assistantToken"))));
        routes.put(root + "/time-plan/:date", { summary: "Atomically update authorized time blocks", body: personalTimePlanUpdateSchema, response: personalTimePlanSchema }, async context => context.json(timeBlocks.updatePersonalPlan(context.req.param("date"), await context.req.json(), context.get("assistantToken"))));
        routes.get(root + "/daily-summary/:date", { summary: "Read explicitly authorized shared daily fields", response: z.object({ date: z.iso.date(), revision: z.number().int().nonnegative().optional(), value: z.record(z.string(), z.unknown()), unresolvedFields: z.array(z.string()) }) }, context => {
            const token = context.get("assistantToken");
            const state = daily.read(context.req.param("date"));
            const permissions: [PersonalScope, PersonalDailyField[]][] = [
                [PersonalScope.StatusRead, ["weather", "mood", "water", "exercise", "wishReview"]],
                [PersonalScope.NotesRead, ["goal", "journal"]],
                [PersonalScope.PDCARead, ["pdca"]],
                [PersonalScope.SuccessRead, ["success"]],
            ];
            const allowed = permissions.filter(([scope]) => !token || token.personalScopes.includes(scope)).flatMap(([, fields]) => fields);

            return context.json({ date: state.date, ...(allowed.includes("pdca") ? { revision: state.revision } : {}), value: Object.fromEntries(allowed.map(field => [field, state.value[field]])), unresolvedFields: state.conflictFields.filter(field => allowed.includes(field)) });
        });
        routes.put(root + "/daily-pdca/:date", { summary: "Update selected shared daily PDCA phases", body: personalPDCAUpdateSchema, response: personalPDCAResultSchema }, async context => context.json(daily.updatePDCA(context.req.param("date"), await context.req.json())));
        routes.get(root + "/daily-focus/:date", { summary: "Read authorized active focus across spaces", response: z.object({ active: z.array(z.object({ spaceId: APIResponses.id, state: APIResponses.focusState })), hasPrivateFocus: z.boolean(), needsResolution: z.boolean() }) }, context => {
            const token = context.get("assistantToken");
            const states = planning.listSpaces().map(space => ({ spaceId: space.id, state: focus.read(space.id, context.req.param("date")) })).filter(item => item.state.focus !== null);
            const active = states.filter(item => !token || token.grants.some(grant => grant.spaceId === item.spaceId && grant.scopes.includes(AccessScope.Focus)));

            return context.json({ active, hasPrivateFocus: active.length !== states.length, needsResolution: states.length > 1 });
        });

        routes.get(root + "/daily-entries", { summary: "List dates with personal or space activity", response: z.array(z.object({ date: z.iso.date() })), query: APIQueries.daily }, context => {
            const query = APIQueries.daily.parse(context.req.query());
            return context.json(daily.list(query.from, query.to, query.limit));
        });

        routes.get(root + "/daily-checks", { summary: "List the owner's PDCA checks (C) in an inclusive date range", response: z.array(dailyCheckSchema), query: APIQueries.range }, context => {
            const { from, to } = APIQueries.range.parse(context.req.query());
            return context.json(daily.listChecks(from, to));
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
