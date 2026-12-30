import { z } from "zod";
import { TEXT_LIMIT } from "./TextLimits.ts";

const id = z.number().int().positive();
const text = z.string().max(TEXT_LIMIT);

/** What the owner noticed in one moment: a wholesome side, an unwholesome side, or only one of them. */
export const awarenessContentSchema = z.strictObject({
    minuteOfDay: z.number().int().min(0).max(1439).describe("Taipei local minutes since midnight"),
    themeId: id.nullable().describe("The practised theme, or null when none was chosen"),
    positive: text.describe("The wholesome thought, word or act"),
    negative: text.describe("The unwholesome thought, word or act"),
    todo: text.describe("A small act within 24 hours that answers the negative side"),
    todoDone: z.boolean(),
    isBest: z.boolean().describe("Picked by the owner as one of the day's best moments"),
    isImprovement: z.boolean().describe("Picked by the owner as one of the day's moments to improve"),
    nextTime: text.describe("What the owner will do when this happens again"),
});
export type AwarenessContent = z.infer<typeof awarenessContentSchema>;

export const awarenessInputSchema = awarenessContentSchema.refine(value => [value.positive, value.negative].some(side => side.trim()), "Record at least one side");

/** The work a note led to; it lives with the other actions of its own date. */
const awarenessActionSchema = z.object({ id, date: z.iso.date(), title: z.string(), done: z.boolean() });

export const awarenessActionInputSchema = z.strictObject({ spaceId: id, date: z.iso.date(), title: z.string().trim().min(1).max(120), compassItemId: id.nullable().describe("The nine-grid cell that shows the action, or null for none") });
export type AwarenessActionInput = z.infer<typeof awarenessActionInputSchema>;

export const awarenessNoteSchema = awarenessContentSchema.extend({ id, action: awarenessActionSchema.nullable() });
export type AwarenessNote = z.infer<typeof awarenessNoteSchema>;

export const awarenessUpdateSchema = z.strictObject({
    expected: awarenessContentSchema.describe("The note this edit started from, without its id and action"),
    value: awarenessInputSchema,
});
export type AwarenessUpdate = z.infer<typeof awarenessUpdateSchema>;

export const awarenessThemeSchema = z.object({ id, name: z.string(), archived: z.boolean() });
export type AwarenessTheme = z.infer<typeof awarenessThemeSchema>;

const themeListSchema = z.array(z.strictObject({ id: id.nullable(), name: z.string().trim().min(1).max(40) })).max(30)
    .refine(themes => new Set(themes.map(theme => theme.name)).size === themes.length, "Each theme name can be used once");
export const awarenessThemeUpdateSchema = z.strictObject({
    expected: z.array(awarenessThemeSchema),
    themes: themeListSchema.describe("Every theme to keep, in order; a missing theme is archived and a null id adds one"),
});
export type AwarenessThemeUpdate = z.infer<typeof awarenessThemeUpdateSchema>;

/** One day of awareness notes in time order, with the themes needed to name them. */
export const awarenessDaySchema = z.object({ date: z.iso.date(), themes: z.array(awarenessThemeSchema), notes: z.array(awarenessNoteSchema) });
export type AwarenessDay = z.infer<typeof awarenessDaySchema>;
