import { z } from "zod";

export const DAY_PLAN_START = 7 * 60;
export const DAY_PLAN_END = 24 * 60;
export const DAY_PLAN_STEP = 15;

const id = z.number().int().positive();
const blockFields = z.object({
    title: z.string().trim().min(1).max(120),
    startMinute: z.number().int().min(DAY_PLAN_START).max(DAY_PLAN_END - DAY_PLAN_STEP).multipleOf(DAY_PLAN_STEP),
    durationMinutes: z.number().int().min(DAY_PLAN_STEP).max(DAY_PLAN_END - DAY_PLAN_START).multipleOf(DAY_PLAN_STEP),
    objectiveId: id.nullable(),
    executionId: id.nullable(),
});

export const timeBlockInputSchema = blockFields.refine(value => value.startMinute + value.durationMinutes <= DAY_PLAN_END, "Time block must end by midnight");
export const timeBlockSchema = blockFields.extend({ id, date: z.iso.date() });
export type TimeBlockInput = z.infer<typeof timeBlockInputSchema>;
export type TimeBlock = z.infer<typeof timeBlockSchema>;

export const personalTimeBlockInputSchema = timeBlockInputSchema.safeExtend({ spaceId: id.nullable() }).refine(value => value.spaceId !== null || (value.objectiveId === null && value.executionId === null), "Linked blocks require a source space");
export const personalTimeBlockSchema = timeBlockSchema.extend({ spaceId: id.nullable() });
export type PersonalTimeBlockInput = z.infer<typeof personalTimeBlockInputSchema>;
export type PersonalTimeBlock = z.infer<typeof personalTimeBlockSchema>;

export const timePlanUpdateSchema = z.strictObject({
    expectedBlocks: z.array(timeBlockSchema).max(1000),
    upserts: z.array(timeBlockInputSchema.safeExtend({ id: id.optional() }).strict()).max(100),
    removeIds: z.array(id).max(100),
}).superRefine((value, context) => {
    const ids = [...value.upserts.flatMap(block => block.id === undefined ? [] : [block.id]), ...value.removeIds];
    if (new Set(ids).size !== ids.length) {
        context.addIssue({ code: "custom", message: "Each existing time block may be changed only once" });
    }
});
export type TimePlanUpdate = z.infer<typeof timePlanUpdateSchema>;

export const busyIntervalSchema = blockFields.pick({ startMinute: true, durationMinutes: true });
export const personalTimePlanSchema = z.object({ blocks: z.array(personalTimeBlockSchema), busy: z.array(busyIntervalSchema) });
export type PersonalTimePlan = z.infer<typeof personalTimePlanSchema>;

export const personalTimePlanUpdateSchema = z.strictObject({
    expected: personalTimePlanSchema,
    upserts: z.array(personalTimeBlockInputSchema.safeExtend({ id: id.optional() }).strict()).max(100),
    removeIds: z.array(id).max(100),
}).superRefine((value, context) => {
    const ids = [...value.upserts.flatMap(block => block.id === undefined ? [] : [block.id]), ...value.removeIds];
    if (new Set(ids).size !== ids.length) {
        context.addIssue({ code: "custom", message: "Each existing time block may be changed only once" });
    }
});
export type PersonalTimePlanUpdate = z.infer<typeof personalTimePlanUpdateSchema>;
