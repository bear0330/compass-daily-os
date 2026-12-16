import { z } from "zod";
import { dailySchema } from "./Contracts.ts";

export const personalDailyValueSchema = z.object(dailySchema.shape).omit({ reflections: true, points: true }).superRefine((value, context) => {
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

export const personalDailyUpdateSchema = z.strictObject({
    expectedRevision: z.number().int().nonnegative(),
    value: personalDailyValueSchema,
    resolveMigration: z.boolean(),
});
export type PersonalDailyUpdate = z.infer<typeof personalDailyUpdateSchema>;
