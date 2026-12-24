import { z } from "zod";
import { TEXT_LIMIT } from "./TextLimits.ts";

export const HORIZON_YEARS = 7;
const LATEST_HORIZON_YEARS = 10;

export const horizonSchema = z.object({
    endDate: z.iso.date(),
    yearVision: z.string().max(TEXT_LIMIT),
    weekVision: z.string().max(TEXT_LIMIT),
    updatedAt: z.iso.datetime({ offset: true }),
});
export type Horizon = z.infer<typeof horizonSchema>;

export const horizonInputSchema = horizonSchema.omit({ updatedAt: true })
    .refine(value => Number(value.endDate.slice(0, 4)) <= new Date().getUTCFullYear() + LATEST_HORIZON_YEARS, "The horizon must end within ten years");
export type HorizonInput = z.infer<typeof horizonInputSchema>;

const horizonContentSchema = horizonSchema.omit({ updatedAt: true }).extend({ endDate: horizonSchema.shape.endDate.nullable() });
export type HorizonContent = z.infer<typeof horizonContentSchema>;
export const horizonUpdateSchema = z.strictObject({
    expected: horizonContentSchema.describe("The horizon this edit started from; endDate is null when none was set"),
    value: horizonInputSchema,
});
export type HorizonUpdate = z.infer<typeof horizonUpdateSchema>;
