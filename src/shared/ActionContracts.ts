import { z } from "zod";
import { WorkStatus } from "./FocusContracts.ts";

const id = z.number().int().positive();
export const actionWorkInputSchema = z.object({
    status: z.enum(WorkStatus),
    note: z.string().max(20000),
    nextAction: z.string().max(20000),
    reference: z.string().max(20000),
});
export const actionWorkSchema = actionWorkInputSchema.extend({ id, createdAt: z.iso.datetime({ offset: true }) });
export type ActionWorkInput = z.infer<typeof actionWorkInputSchema>;
export type ActionWork = z.infer<typeof actionWorkSchema>;

export enum ContinuationKind {
    Action = 1,
    Goal = 2,
}

export const continuationChoiceSchema = z.object({ kind: z.enum(ContinuationKind), sourceId: id });
export const continuationInputSchema = z.object({
    date: z.iso.date(),
    sourceDate: z.iso.date(),
    choices: z.array(continuationChoiceSchema).min(1).max(200),
}).refine(value => value.sourceDate < value.date);
export const continuationCandidateSchema = continuationChoiceSchema.extend({
    title: z.string(),
    sourceDate: z.iso.date(),
    itemIds: z.array(id),
    objectiveIds: z.array(id),
    work: actionWorkSchema.nullable(),
    previousContent: z.string(),
});
export type ContinuationCandidate = z.infer<typeof continuationCandidateSchema>;
export type ContinuationInput = z.infer<typeof continuationInputSchema>;
