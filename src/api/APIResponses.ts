import { actionWorkSchema } from "../shared/ActionContracts.ts";
import { timeBlockSchema } from "../shared/TimeBlockContracts.ts";
import { z } from "zod";
import { compassResponseSchema, dailySchema } from "../shared/Contracts.ts";
import { goalSchema, draftSchema, dimensionInputSchema, labelInputSchema, spaceInputSchema, focusSchema, checkInSchema } from "../shared/PlanningContracts.ts";
import { metricInputSchema, executionInputSchema, targetSchema, AchievementStatus, compassGoalInputSchema, compassExecutionSchema } from "../shared/ExecutionContracts.ts";
import { checkpointSchema, resumeInputSchema, workStateSchema } from "../shared/FocusContracts.ts";
import { accessGrantsSchema } from "../shared/AccessContracts.ts";
import { assignmentsSchema, fieldSetSchema } from "../shared/CustomFieldContracts.ts";
import { bottleneckSchema } from "../shared/BottleneckContracts.ts";
import { horizonSchema } from "../shared/HorizonContracts.ts";
import { reviewTextSchema, reviewUpdateSchema } from "../shared/ReviewContracts.ts";

export class APIResponses {
    static readonly id = z.number().int().positive();
    static readonly identifier = z.object({ id: this.id });
    static readonly date = z.iso.date();
    static readonly timestamp = z.iso.datetime({ offset: true });
    static readonly space = spaceInputSchema.extend({ id: this.id });
    static readonly dimension = dimensionInputSchema.extend({ id: this.id, archived: z.boolean().optional() });
    static readonly label = labelInputSchema.extend({ id: this.id, archived: z.boolean().optional() });
    static readonly goal = z.object({ ...goalSchema.shape, dimensionName: z.string().nullable().optional(), parentTitle: z.string().nullable().optional(), labels: z.array(this.label).optional() });
    static readonly version = z.object({ id: this.id, setKey: z.string(), version: this.id, createdAt: this.timestamp });
    static readonly versionSnapshot = z.object({ version: this.version, goals: z.array(this.goal), customFields: assignmentsSchema.optional() });
    static readonly planning = z.object({ ...draftSchema.shape, goals: z.array(this.goal), hasDraft: z.boolean(), versions: z.array(this.version), dimensions: z.array(this.dimension), labels: z.array(this.label) });
    static readonly horizon = horizonSchema.nullable();
    static readonly compass = compassResponseSchema;
    static readonly daily = z.object({ ...dailySchema.shape, id: this.id.nullable(), date: this.date });
    static readonly dailyIndex = z.object({ id: this.id, date: this.date });
    static readonly metric = metricInputSchema.extend({ id: this.id });
    static readonly execution = z.object({ ...executionInputSchema.shape, labelIds: z.array(this.id), id: this.id, createdAt: this.timestamp, effortMinutes: z.number().int().nullable(), isCheckIn: z.boolean(), checklist: z.boolean(), dailyObjectiveId: this.id.nullable(), directObjectiveId: this.id.nullable(), work: actionWorkSchema.nullable().optional(), continuedFrom: this.date.nullable().optional() });
    static readonly compassGoal = compassGoalInputSchema.extend({ id: this.id });
    static readonly compassExecution = compassExecutionSchema;
    static readonly achievement = z.object({ target: targetSchema, actual: z.number().nullable(), count: z.number().int().nonnegative(), from: this.date, to: this.date, unit: z.string(), status: z.enum(AchievementStatus) });
    static readonly focus = focusSchema.extend({ id: this.id, date: this.date, createdAt: this.timestamp, onBottleneck: z.boolean().nullable() });
    static readonly checkIn = checkInSchema.extend({ id: this.id, objectiveId: this.id, executionId: this.id, createdAt: this.timestamp });
    static readonly checkpoint = checkpointSchema;
    static readonly focusState = z.object({ focus: this.focus.nullable(), history: z.array(this.focus), checkIns: z.array(this.checkIn), checkpoints: z.array(this.checkpoint), effortMinutes: z.number().nullable() });
    static readonly resumePoint = resumeInputSchema.extend({ id: this.id, createdAt: this.timestamp, resumedAt: this.timestamp.nullable() });
    static readonly resumption = z.object({ id: this.id, resumedAt: this.timestamp });
    static readonly reviewNote = reviewTextSchema.extend({ id: this.id, period: reviewUpdateSchema.shape.period, from: this.date, to: this.date, updatedAt: this.timestamp });
    static readonly review = z.object({
        period: reviewUpdateSchema.shape.period, from: this.date, to: this.date, note: this.reviewNote.nullable(),
        recordedDays: z.number().int(), completedEvents: z.number().int(), recordedEvents: z.number().int(), effortMinutes: z.number().nullable(),
        goals: z.array(z.object({ goal: this.goal, achievements: z.array(this.achievement), spaceId: this.id.optional(), spaceName: z.string().optional() })), records: z.array(this.execution.extend({ spaceId: this.id.optional(), spaceName: z.string().optional() })),
    });
    static readonly token = accessGrantsSchema.extend({ legacy: z.boolean(), id: this.id, createdAt: this.timestamp, expiresAt: this.timestamp.nullable(), revokedAt: this.timestamp.nullable() });
    static readonly issuedToken = this.token.extend({ token: z.string() });
    static readonly spaceExport = z.object({
        formatVersion: z.number().int(), exportedAt: this.timestamp, space: this.space, from: this.date, to: this.date,
        compasses: z.array(this.compass), spaceFields: assignmentsSchema, fieldSets: z.array(fieldSetSchema),
        plan: this.planning, draft: this.planning, horizon: this.horizon, bottlenecks: z.array(bottleneckSchema), versions: z.array(this.versionSnapshot), metrics: z.array(this.metric),
        dailyEntries: z.array(this.daily), compassGoals: z.array(this.compassGoal), records: z.array(this.execution),
        timeBlocks: z.array(timeBlockSchema), checkpoints: z.array(this.checkpoint), dailyFocus: z.array(this.focusState.extend({ date: this.date })),
        resumePoints: z.array(this.resumePoint), workStates: z.array(workStateSchema), reviews: z.array(this.reviewNote),
    });
}
