import { TEXT_LIMIT } from "./TextLimits.ts";
import type { Checkpoint } from "./FocusContracts.ts";
import { z } from "zod";
import { scheduleSchema, targetSchema } from "./ExecutionContracts.ts";
import { assignmentsSchema, type FieldAssignment } from "./CustomFieldContracts.ts";

export enum Scale {
    Timeless = 1,
    Unscheduled = 2,
    Year = 3,
    Month = 4,
    Week = 5,
    Day = 6,
    Quarter = 7,
    SevenYears = 8,
}

/** Listed from the farthest time horizon to the nearest; the stored numbers carry no order. */
export const scaleLabels = new Map([
    [Scale.Timeless, "無時程"],
    [Scale.Unscheduled, "待配置"],
    [Scale.SevenYears, "七年"],
    [Scale.Year, "年"],
    [Scale.Quarter, "季"],
    [Scale.Month, "月"],
    [Scale.Week, "週"],
    [Scale.Day, "日"],
]);

const idSchema = z.number().int().positive();
const nameSchema = z.string().trim().min(1).max(120);
export const spaceInputSchema = z.object({ name: nameSchema, sourceDimensionId: idSchema.nullable() });
export const dimensionInputSchema = z.object({ name: nameSchema, position: z.number().int().nonnegative().optional() });
export const labelInputSchema = z.object({ name: nameSchema, color: z.string().regex(/^#[0-9a-fA-F]{6}$/), position: z.number().int().nonnegative().optional() });

export type LabelInput = z.infer<typeof labelInputSchema>;
export type Space = { id: number; name: string; sourceDimensionId: number | null };
export type Dimension = { id: number; name: string; archived?: boolean; position?: number };
export type Label = Dimension & { color: string };

export enum DeadlineKind { Adjustable = 1, Fixed = 2 }

export const goalSchema = z.object({
    id: idSchema,
    title: nameSchema,
    description: z.string().max(TEXT_LIMIT),
    dimensionId: idSchema.nullable(),
    parentId: idSchema.nullable(),
    scale: z.enum(Scale).describe("1 timeless, 2 unscheduled, 8 seven-year horizon, 3 year, 7 quarter, 4 month, 5 week, 6 day"),
    period: z.iso.date().nullable().describe("First day of the period; null for timeless, unscheduled and seven-year goals"),
    deadline: z.iso.date().nullable(),
    deadlineAt: z.iso.datetime({ offset: true }).nullable().optional(),
    deadlineKind: z.enum(DeadlineKind).optional(),
    labelIds: z.array(idSchema).max(100),
    position: z.number().int().min(0),
    schedule: scheduleSchema.nullable().optional(),
    targets: z.array(targetSchema).max(30).optional(),
    customFields: assignmentsSchema.optional(),
}).superRefine((value, context) => {
    if (value.deadlineAt && (!value.deadline || new Date(new Date(value.deadlineAt).getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10) !== value.deadline)) {
        context.addIssue({ code: "custom", message: "Deadline time must match the Taipei business date" });
    }
});

export type Goal = z.infer<typeof goalSchema>;

export const goalChangesSchema = z.strictObject(z.object(goalSchema.shape).omit({ id: true }).partial().shape)
    .refine(value => Object.keys(value).length > 0, "At least one goal field must change");
export const goalUpdateSchema = z.strictObject({
    expectedRevision: z.number().int().nonnegative(),
    changes: goalChangesSchema,
});
export type GoalUpdate = z.infer<typeof goalUpdateSchema>;
export type GoalSnapshot = Goal & {
    dimensionName?: string | null;
    parentTitle?: string | null;
    labels?: Label[];
};

export const draftSchema = z.object({
    revision: z.number().int().nonnegative(),
    goals: z.array(goalSchema).max(10000),
    collectionFields: z.record(z.string().regex(/^(open|horizon|year|quarter:\d{4}|month:\d{4}|week:\d{4}|day:\d{4}-\d{2})$/), assignmentsSchema).optional(),
});

export type DraftInput = z.infer<typeof draftSchema>;
/** What the owner edits in one space's plan, without its revision. */
export type PlanContent = Required<Omit<DraftInput, "revision">>;
export type PlanVersion = { id: number; setKey: string; version: number; createdAt: string };
export type VersionSnapshot = { version: PlanVersion; goals: GoalSnapshot[]; customFields: FieldAssignment[] };
export const quickGoalSchema = z.object({
    date: z.iso.date(),
    title: nameSchema,
    parentId: idSchema.nullable(),
    dimensionId: idSchema.nullable(),
    executionId: idSchema.optional(),
    labelIds: z.array(idSchema).max(100).optional(),
});
export type QuickGoalInput = z.infer<typeof quickGoalSchema>;

export const restorationSchema = z.object({ revision: z.number().int().nonnegative(), versionId: idSchema });

export type PlanningState = {
    revision: number;
    goals: GoalSnapshot[];
    hasDraft: boolean;
    collectionFields: Record<string, FieldAssignment[]>;
    versions: PlanVersion[];
    dimensions: Dimension[];
    labels: Label[];
};

export const focusSchema = z.object({
    objectiveId: idSchema,
    outcome: z.string().trim().min(1).max(TEXT_LIMIT),
    minimumOutcome: z.string().max(TEXT_LIMIT).optional(),
    workEstimateMinutes: z.number().int().min(0).max(1000000).nullable().optional(),
    budgetMinutes: z.number().int().min(0).max(1440).nullable(),
    checkpointAt: z.iso.datetime({ offset: true }).nullable(),
    nextAction: z.string().max(TEXT_LIMIT),
    reason: z.string().max(TEXT_LIMIT),
});
export type FocusInput = z.infer<typeof focusSchema>;
export type Focus = FocusInput & { id: number; date: string; createdAt: string; onBottleneck: boolean | null };
export enum Forecast {
    OnTrack = 1,
    Unknown = 2,
    ReduceScope = 3,
    Delay = 4,
    Completed = 5,
}
export const forecastLabels = {
    [Forecast.OnTrack]: "預期可完成",
    [Forecast.Unknown]: "尚不確定",
    [Forecast.ReduceScope]: "需調整範圍",
    [Forecast.Delay]: "可能延期",
    [Forecast.Completed]: "已完成",
};
export const checkInSchema = z.object({
    focusId: idSchema,
    outcome: z.string().trim().min(1).max(TEXT_LIMIT),
    blocker: z.string().max(TEXT_LIMIT),
    nextAction: z.string().max(TEXT_LIMIT),
    forecast: z.enum(Forecast),
    effortMinutes: z.number().int().min(0).max(1440).nullable(),
    checkpointAt: z.iso.datetime({ offset: true }).nullable(),
});
export type CheckInInput = z.infer<typeof checkInSchema>;
export type CheckIn = CheckInInput & { id: number; objectiveId: number; executionId: number; createdAt: string };
export type DailyFocusState = { focus: Focus | null; history: Focus[]; checkIns: CheckIn[]; checkpoints: Checkpoint[]; effortMinutes: number | null };
