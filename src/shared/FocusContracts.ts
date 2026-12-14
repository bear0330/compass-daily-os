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
