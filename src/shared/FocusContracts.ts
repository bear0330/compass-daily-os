import { z } from "zod";

export const resumeInputSchema = z.object({
    objectiveId: z.number().int().positive(),
    content: z.string().trim().min(1).max(20000),
    blocker: z.string().max(20000),
    nextAction: z.string().trim().min(1).max(20000),
    reference: z.string().max(20000),
    reason: z.string().max(20000),
    resumeAt: z.iso.datetime({ offset: true }).nullable(),
});
export type ResumeInput = z.infer<typeof resumeInputSchema>;
export type ResumePoint = ResumeInput & { id: number; createdAt: string; resumedAt: string | null };
export type Checkpoint = { id: number; focusId: number; objectiveId: number; date: string; dueAt: string; status: number; createdAt: string };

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
    note: z.string().max(20000),
});
export const workStateSchema = workStateInputSchema.extend({ id: z.number().int().positive(), objectiveId: z.number().int().positive(), createdAt: z.iso.datetime({ offset: true }) });
export type WorkStateInput = z.infer<typeof workStateInputSchema>;
export type WorkState = z.infer<typeof workStateSchema>;
