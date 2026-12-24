import { TEXT_LIMIT } from "./TextLimits.ts";
import { z } from "zod";
import { WorkStatus } from "./FocusContracts.ts";
import { executionInputSchema } from "./ExecutionContracts.ts";

const id = z.number().int().positive();
export const actionWorkInputSchema = z.object({
    status: z.enum(WorkStatus),
    note: z.string().max(TEXT_LIMIT),
    nextAction: z.string().max(TEXT_LIMIT),
    reference: z.string().max(TEXT_LIMIT),
});
export const actionWorkSchema = actionWorkInputSchema.extend({ id, createdAt: z.iso.datetime({ offset: true }) });
export type ActionWorkInput = z.infer<typeof actionWorkInputSchema>;

export const actionDetailsSchema = actionWorkInputSchema.extend({
    content: executionInputSchema.shape.content,
    labelIds: z.array(id).max(100),
});
export type ActionDetailsInput = z.infer<typeof actionDetailsSchema>;

export const actionWorkUpdateSchema = z.strictObject({ expected: actionDetailsSchema, value: actionDetailsSchema });
export type ActionWorkUpdate = z.infer<typeof actionWorkUpdateSchema>;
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
    labelIds: z.array(id),
    work: actionWorkSchema.nullable(),
    previousContent: z.string(),
});
export type ContinuationCandidate = z.infer<typeof continuationCandidateSchema>;
export type ContinuationInput = z.infer<typeof continuationInputSchema>;
