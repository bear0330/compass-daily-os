import { actionWorkSchema } from "./ActionContracts.ts";
import { z } from "zod";
import { Completion } from "./ExecutionContracts.ts";
import { Forecast } from "./PlanningContracts.ts";
import { timeBlockSchema } from "./TimeBlockContracts.ts";

export enum DailyComparisonStatus {
    Upcoming = 1,
    AwaitingReport = 2,
    NoReportAfterEnd = 3,
    Reported = 4,
    Completed = 5,
    NotCompleted = 6,
    Unlinked = 7,
}

const evidenceSchema = z.object({
    id: z.number().int().positive(),
    title: z.string(),
    content: z.string(),
    completion: z.enum(Completion).nullable(),
    effortMinutes: z.number().int().nullable(),
    forecast: z.enum(Forecast).nullable(),
    blocker: z.string(),
    nextAction: z.string(),
});

export const dailyComparisonSchema = z.object({
    date: z.iso.date(),
    groups: z.array(z.object({
        blocks: z.array(timeBlockSchema),
        status: z.enum(DailyComparisonStatus),
        plannedMinutes: z.number().int(),
        actualMinutes: z.number().int().nullable(),
        gapMinutes: z.number().int().nullable(),
        unmeasuredCount: z.number().int(),
        evidence: z.array(evidenceSchema),
    })),
    unplanned: z.array(evidenceSchema),
    ambiguous: z.array(evidenceSchema),
    pending: z.array(z.object({ id: z.number().int().positive(), title: z.string(), work: actionWorkSchema })),
});

export type DailyComparison = z.infer<typeof dailyComparisonSchema>;
export type DailyComparisonEvidence = z.infer<typeof evidenceSchema>;
