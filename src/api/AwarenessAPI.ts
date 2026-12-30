import { z } from "zod";
import type { AwarenessService } from "../application/AwarenessService.ts";
import { awarenessActionInputSchema, awarenessDaySchema, awarenessInputSchema, awarenessNoteSchema, awarenessThemeSchema, awarenessThemeUpdateSchema, awarenessUpdateSchema } from "../shared/AwarenessContracts.ts";
import { APIQueries } from "./APIQueries.ts";
import { APIResponses } from "./APIResponses.ts";
import type { APIRoutes } from "./APIRoutes.ts";

export class AwarenessAPI {
    static register(routes: APIRoutes, service: AwarenessService) {
        const root = "/api/v1/personal";
        const day = root + "/awareness-days/:date";
        const note = day + "/notes/:id";
        const id = APIQueries.id;

        routes.get(day, { summary: "Read one day's awareness notes and the themes that name them", response: awarenessDaySchema }, context => context.json(service.readDay(context.req.param("date")!)));
        routes.post(day + "/notes", { summary: "Record an awareness note", body: awarenessInputSchema, response: awarenessNoteSchema, status: 201 }, async context => context.json(service.createNote(context.req.param("date")!, await context.req.json()), 201));
        routes.put(note, { summary: "Edit an awareness note", body: awarenessUpdateSchema, response: awarenessNoteSchema }, async context => context.json(service.updateNote(context.req.param("date")!, id.parse(context.req.param("id")), await context.req.json())));
        routes.post(note + "/actions", { summary: "Arrange an action that answers an awareness note", body: awarenessActionInputSchema, response: awarenessNoteSchema, status: 201 }, async context => context.json(service.arrangeAction(context.req.param("date")!, id.parse(context.req.param("id")), await context.req.json()), 201));
        routes.delete(note, { summary: "Remove an awareness note", response: APIResponses.identifier }, context => context.json(service.removeNote(context.req.param("date")!, id.parse(context.req.param("id")))));

        routes.put(root + "/awareness-themes", { summary: "Replace the owner's list of awareness themes", body: awarenessThemeUpdateSchema, response: z.array(awarenessThemeSchema) }, async context => context.json(service.saveThemes(await context.req.json())));
    }
}
