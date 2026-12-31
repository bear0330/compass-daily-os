import { TEXT_LIMIT } from "./TextLimits.ts";
import { z } from "zod";
import { dailySchema } from "./Contracts.ts";

export const personalDailyValueSchema = z.object(dailySchema.shape).omit({ reflections: true, points: true }).extend({
    moodNote: z.string().max(TEXT_LIMIT).default(""),
    wishReview: z.boolean().default(false).describe("Whether the owner read the list of wishes, problems and solutions that day"),
}).superRefine((value, context) => {
    if (new Set(value.pdca.map(item => item.phase)).size !== 4) {
        context.addIssue({ code: "custom", message: "Each PDCA phase is required" });
    }
});
export type PersonalDailyValue = z.infer<typeof personalDailyValueSchema>;
export const personalDailyFieldSchema = personalDailyValueSchema.keyof();
export type PersonalDailyField = z.infer<typeof personalDailyFieldSchema>;

export const personalDailySourceSchema = z.object({
    entryId: z.number().int().positive(),
    spaceId: z.number().int().positive(),
    spaceName: z.string(),
    value: personalDailyValueSchema,
});
export type PersonalDailySource = z.infer<typeof personalDailySourceSchema>;

export const personalDailyStateSchema = z.object({
    date: z.iso.date(),
    revision: z.number().int().nonnegative(),
    value: personalDailyValueSchema,
    conflictFields: z.array(personalDailyFieldSchema),
    sources: z.array(personalDailySourceSchema),
});
export type PersonalDailyState = z.infer<typeof personalDailyStateSchema>;

export const spaceDailyValueSchema = z.object(dailySchema.shape).pick({ journal: true, goal: true, reflections: true }).superRefine((value, context) => {
    if (new Set(value.reflections.map(item => item.itemId)).size !== value.reflections.length) {
        context.addIssue({ code: "custom", message: "Duplicate compass item" });
    }
});
export type SpaceDailyValue = z.infer<typeof spaceDailyValueSchema>;

const spaceDailyChangeSchema = z.strictObject({
    spaceId: z.number().int().positive(),
    expected: spaceDailyValueSchema,
    value: spaceDailyValueSchema,
});

export const personalDailyUpdateSchema = z.strictObject({
    expectedRevision: z.number().int().nonnegative(),
    value: personalDailyValueSchema,
    resolveMigration: z.boolean(),
    spaces: z.array(spaceDailyChangeSchema).max(100).optional(),
}).superRefine((value, context) => {
    const spaces = value.spaces ?? [];
    if (new Set(spaces.map(space => space.spaceId)).size !== spaces.length) {
        context.addIssue({ code: "custom", message: "Each space may be saved only once" });
    }
});
export type PersonalDailyUpdate = z.infer<typeof personalDailyUpdateSchema>;

export const personalPDCAUpdateSchema = z.strictObject({
    expectedRevision: z.number().int().nonnegative(),
    changes: z.array(z.strictObject(dailySchema.shape.pdca.element.shape)).min(1).max(4),
}).refine(value => new Set(value.changes.map(item => item.phase)).size === value.changes.length, "Each changed phase must be unique");

export type PersonalPDCAUpdate = z.infer<typeof personalPDCAUpdateSchema>;
export const personalPDCAResultSchema = personalDailyStateSchema.pick({ date: true, revision: true }).extend({ pdca: dailySchema.shape.pdca });
