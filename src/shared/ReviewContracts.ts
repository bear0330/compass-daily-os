import { TEXT_LIMIT } from "./TextLimits.ts";
import { z } from "zod";
import type { Achievement, ExecutionRecord } from "./ExecutionContracts.ts";
import type { GoalSnapshot } from "./PlanningContracts.ts";

export enum ReviewPeriod {
    Day = 1,
    Week = 2,
    Month = 3,
    Quarter = 4,
    Year = 5,
}

export const reviewPeriodLabels = {
    [ReviewPeriod.Day]: "日",
    [ReviewPeriod.Week]: "週",
    [ReviewPeriod.Month]: "月",
    [ReviewPeriod.Quarter]: "季",
    [ReviewPeriod.Year]: "年",
};

export const reviewTextSchema = z.object({
    reflection: z.string().max(TEXT_LIMIT),
    improvement: z.string().max(TEXT_LIMIT),
});
export type ReviewText = z.infer<typeof reviewTextSchema>;

export const reviewUpdateSchema = z.strictObject({
    period: z.enum(ReviewPeriod),
    date: z.iso.date(),
    expected: reviewTextSchema.describe("The texts this edit started from; empty when the period had no review"),
    value: reviewTextSchema,
});
export type ReviewUpdate = z.infer<typeof reviewUpdateSchema>;
export type ReviewNote = ReviewText & { id: number; period: ReviewPeriod; from: string; to: string; updatedAt: string };
export type ReviewSummary = {
    period: ReviewPeriod;
    from: string;
    to: string;
    note: ReviewNote | null;
    recordedDays: number;
    completedEvents: number;
    recordedEvents: number;
    effortMinutes: number | null;
    goals: { goal: GoalSnapshot; achievements: Achievement[]; spaceId?: number; spaceName?: string }[];
    records: (ExecutionRecord & { spaceId?: number; spaceName?: string })[];
};
