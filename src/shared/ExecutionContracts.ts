import { TEXT_LIMIT } from "./TextLimits.ts";
import type { ActionWork } from "./ActionContracts.ts";
import { z } from "zod";

const id = z.number().int().positive();
export enum Completion { NotDone = 1, Done = 2 }
export enum Aggregate { Count = 1, Sum = 2, Average = 3, Latest = 4, Completion = 5 }
export enum EvaluationPeriod { Day = 1, Week = 2, Month = 3, Year = 4, Custom = 5, Quarter = 6 }
export enum Comparison { AtLeast = 1, AtMost = 2, Range = 3 }
export enum AchievementStatus { Missing = 1, Pending = 2, Achieved = 3, NotAchieved = 4 }
export const metricInputSchema = z.object({ name: z.string().trim().min(1).max(120), unit: z.string().trim().min(1).max(40) });
export type Metric = z.infer<typeof metricInputSchema> & { id: number };
export const scheduleSchema = z.object({
    weekdays: z.array(z.number().int().min(1).max(7)).max(7),
    dates: z.array(z.iso.date()).max(366),
    from: z.iso.date().nullable(),
    to: z.iso.date().nullable(),
}).refine(value => !value.from || !value.to || value.from <= value.to);
export const targetSchema = z.object({
    metricId: id.nullable(),
    sourceObjectiveIds: z.array(id).max(100).optional(),
    aggregate: z.enum(Aggregate),
    period: z.enum(EvaluationPeriod),
    comparison: z.enum(Comparison),
    threshold: z.number(),
    upper: z.number().nullable(),
    from: z.iso.date().nullable(),
    to: z.iso.date().nullable(),
}).superRefine((value, context) => {
    const eventSource = value.aggregate === Aggregate.Count || value.aggregate === Aggregate.Completion;
    if (eventSource !== (value.metricId === null)) {
        context.addIssue({ code: "custom", message: "Invalid measurement source" });
    }
    if (value.comparison === Comparison.Range && (value.upper === null || value.upper < value.threshold)) {
        context.addIssue({ code: "custom", message: "Invalid target range" });
    }
    if (value.period === EvaluationPeriod.Custom && (!value.from || !value.to || value.from > value.to)) {
        context.addIssue({ code: "custom", message: "Invalid evaluation dates" });
    }
});
export type Target = z.infer<typeof targetSchema>;
export type Schedule = z.infer<typeof scheduleSchema>;
export const executionInputSchema = z.object({
    date: z.iso.date(),
    title: z.string().max(120),
    content: z.string().max(TEXT_LIMIT),
    completion: z.enum(Completion).nullable(),
    checklist: z.boolean().optional(),
    effortMinutes: z.number().int().min(0).max(1440).nullable().optional(),
    objectiveIds: z.array(id).max(100),
    labelIds: z.array(id).max(100).optional(),
    measurements: z.array(z.object({ metricId: id, value: z.number() })).max(100),
    compassItemIds: z.array(id).max(100),
}).refine(value => Boolean(value.title.trim() || value.content.trim() || value.completion !== null || value.measurements.length || value.effortMinutes != null), "Record an actual event");
export type ExecutionInput = z.infer<typeof executionInputSchema>;

const executionChangesSchema = z.strictObject(executionInputSchema.shape).omit({ date: true, checklist: true }).partial().refine(value => Object.keys(value).length > 0, "Supply at least one changed field");
export const executionUpdateSchema = z.strictObject({
    expected: executionInputSchema,
    changes: executionChangesSchema,
});
export type ExecutionUpdate = z.infer<typeof executionUpdateSchema>;
export type ExecutionRecord = ExecutionInput & { id: number; labelIds: number[]; createdAt: string; effortMinutes: number | null; isCheckIn: boolean; checklist: boolean; dailyObjectiveId: number | null; directObjectiveId?: number | null; work?: ActionWork | null; continuedFrom?: string | null };
export const compassGoalInputSchema = z.object({ date: z.iso.date(), itemId: id, objectiveId: id });
export const compassExecutionSchema = z.object({ itemId: id, executionId: id });
export type CompassGoal = z.infer<typeof compassGoalInputSchema> & { id: number };
export type Achievement = { target: Target; actual: number | null; count: number; from: string; to: string; unit: string; status: AchievementStatus };
