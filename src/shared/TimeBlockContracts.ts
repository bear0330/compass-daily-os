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
