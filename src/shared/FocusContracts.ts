import { TEXT_LIMIT } from "./TextLimits.ts";
import { z } from "zod";

export const resumeInputSchema = z.object({
    objectiveId: z.number().int().positive(),
    content: z.string().trim().min(1).max(TEXT_LIMIT),
    blocker: z.string().max(TEXT_LIMIT),
    nextAction: z.string().trim().min(1).max(TEXT_LIMIT),
    reference: z.string().max(TEXT_LIMIT),
    reason: z.string().max(TEXT_LIMIT),
    resumeAt: z.iso.datetime({ offset: true }).nullable(),
});
export type ResumeInput = z.infer<typeof resumeInputSchema>;
export type ResumePoint = ResumeInput & { id: number; createdAt: string; resumedAt: string | null };

export enum CheckpointStatus {
    Pending = 1,
    Answered = 2,
    Cancelled = 3,
}

export const checkpointScheduleSchema = z.strictObject({
    focusId: z.number().int().positive(),
    expectedCheckpointId: z.number().int().positive().nullable(),
    dueAt: z.iso.datetime({ offset: true }),
    reason: z.string().trim().min(1).max(2000),
});
export type CheckpointScheduleInput = z.infer<typeof checkpointScheduleSchema>;

export const checkpointSchema = z.object({
    id: z.number().int().positive(),
    focusId: z.number().int().positive(),
    objectiveId: z.number().int().positive(),
    date: z.iso.date(),
    dueAt: z.iso.datetime({ offset: true }),
    status: z.enum(CheckpointStatus),
    createdAt: z.iso.datetime({ offset: true }),
    reason: z.string(),
    replacesCheckpointId: z.number().int().positive().nullable(),
    assistantTokenId: z.number().int().positive().nullable(),
    assistantTokenName: z.string().nullable(),
});
export type Checkpoint = z.infer<typeof checkpointSchema>;

export enum WorkStatus {
    Ready = 1,
    InProgress = 2,
    Waiting = 3,
    Review = 4,
    Paused = 5,
    Completed = 6,
}

export const workStatusLabels = {
    [WorkStatus.Ready]: "可執行",
    [WorkStatus.InProgress]: "進行中",
    [WorkStatus.Waiting]: "等待 AI／外部",
    [WorkStatus.Review]: "待審查",
    [WorkStatus.Paused]: "暫停",
    [WorkStatus.Completed]: "完成",
};

export const workStateInputSchema = z.object({
    status: z.enum(WorkStatus),
    note: z.string().max(TEXT_LIMIT),
});
export const workStateSchema = workStateInputSchema.extend({ id: z.number().int().positive(), objectiveId: z.number().int().positive(), createdAt: z.iso.datetime({ offset: true }) });
export type WorkStateInput = z.infer<typeof workStateInputSchema>;
export type WorkState = z.infer<typeof workStateSchema>;
