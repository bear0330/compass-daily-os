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

export const reviewInputSchema = z.object({
    period: z.enum(ReviewPeriod),
    date: z.iso.date(),
    reflection: z.string().max(TEXT_LIMIT),
    improvement: z.string().max(TEXT_LIMIT),
});
export type ReviewInput = z.infer<typeof reviewInputSchema>;
export type ReviewNote = { id: number; period: ReviewPeriod; from: string; to: string; reflection: string; improvement: string; updatedAt: string };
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
