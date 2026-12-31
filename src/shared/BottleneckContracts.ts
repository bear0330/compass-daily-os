import { z } from "zod";
import { Scale } from "./PlanningContracts.ts";
import { TEXT_LIMIT } from "./TextLimits.ts";

/** How a period's bottleneck relates to the one confirmed before it. */
export enum BottleneckChange {
    Continued = 1,
    Resolved = 2,
    Replaced = 3,
}

export const bottleneckChangeLabels = {
    [BottleneckChange.Continued]: "還在",
    [BottleneckChange.Resolved]: "解開了",
    [BottleneckChange.Replaced]: "換了",
};

const textSchema = z.string().trim().min(1).max(TEXT_LIMIT);
export const bottleneckContentSchema = z.strictObject({
    content: textSchema.describe("The one thing that limits this period's goals most"),
    evidence: textSchema.describe("The facts that point to it"),
    nextAction: textSchema.describe("The next step the owner can take personally"),
    change: z.enum(BottleneckChange).nullable().describe("1 the previous bottleneck continues, 2 it was resolved and this is the next one, 3 another one took its place; null for a space's first bottleneck"),
});
export type BottleneckContent = z.infer<typeof bottleneckContentSchema>;

export const bottleneckPeriodSchema = z.object({
    scale: z.literal([Scale.Month, Scale.Week]).describe("4 month, 5 week"),
    period: z.iso.date().describe("First day of the month, or the Monday of the week"),
});
export type BottleneckPeriod = z.infer<typeof bottleneckPeriodSchema>;

export const bottleneckSchema = z.object({ ...bottleneckPeriodSchema.shape, ...bottleneckContentSchema.shape, id: z.number().int().positive(), updatedAt: z.iso.datetime({ offset: true }) });
export type Bottleneck = z.infer<typeof bottleneckSchema>;

export const bottleneckUpdateSchema = z.strictObject({
    ...bottleneckPeriodSchema.shape,
    expected: bottleneckContentSchema.nullable().describe("The bottleneck this edit started from; null when the period had none"),
    value: bottleneckContentSchema,
});
export type BottleneckUpdate = z.infer<typeof bottleneckUpdateSchema>;

export const bottleneckMarkSchema = z.strictObject({
    focusId: z.number().int().positive(),
    onBottleneck: z.boolean().nullable().describe("Whether the day's core works on the bottleneck; null when unmarked"),
});
export type BottleneckMark = z.infer<typeof bottleneckMarkSchema>;

/** One day's core and the obstacles reported while working on it. */
export const focusDaySchema = z.object({
    date: z.iso.date(),
    outcome: z.string(),
    onBottleneck: z.boolean().nullable(),
    blockers: z.array(z.string()),
});
export type FocusDay = z.infer<typeof focusDaySchema>;

export const dailyCheckSchema = z.object({ date: z.iso.date(), content: z.string() });
export type DailyCheck = z.infer<typeof dailyCheckSchema>;
