import { actionWorkUpdateSchema, continuationInputSchema } from "../shared/ActionContracts.ts";
import { z } from "zod";
import { executionInputSchema, executionUpdateSchema, metricInputSchema, compassGoalInputSchema, compassExecutionSchema, type Metric, type Target } from "../shared/ExecutionContracts.ts";
import { AchievementEvaluator } from "../domain/AchievementEvaluator.ts";
import { ExecutionRepository } from "../infrastructure/ExecutionRepository.ts";
import { PlanningService } from "./PlanningService.ts";
import { PlanningCalendar } from "../domain/PlanningCalendar.ts";
import { Scale } from "../shared/PlanningContracts.ts";
import { GoalChoices } from "../domain/GoalChoices.ts";
import type { WorkState } from "../shared/FocusContracts.ts";

export class ExecutionService {
    constructor(private readonly repository: ExecutionRepository, private readonly planning: PlanningService) {}

    metrics(spaceId: number) {
        return this.repository.listMetrics(spaceId);
    }

    createMetric(spaceId: number, input: unknown) {
        return this.repository.createMetric(spaceId, metricInputSchema.parse(input));
    }

    compassGoals(spaceId: number, date: string) {
        return this.repository.listCompassGoals(spaceId, date);
    }

    linkCompassGoal(spaceId: number, input: unknown) {
        return this.repository.linkCompassGoal(spaceId, compassGoalInputSchema.parse(input));
    }

    ensureDirectAction(spaceId: number, date: string, objectiveId: number) {
        return this.repository.ensureDirectAction(spaceId, z.iso.date().parse(date), objectiveId);
    }

    unlinkCompassGoal(spaceId: number, id: number) {
        this.repository.unlinkCompassGoal(spaceId, id);
        return { id };
    }

    linkCompassExecution(spaceId: number, input: unknown) {
        const value = compassExecutionSchema.parse(input);
        return this.repository.linkCompassExecution(spaceId, value.itemId, value.executionId);
    }

    unlinkCompassExecution(spaceId: number, itemId: number, executionId: number) {
        return this.repository.unlinkCompassExecution(spaceId, itemId, executionId);
    }

    deleteExecution(spaceId: number, id: number) {
        return this.repository.deleteExecution(spaceId, id);
    }

    list(spaceId: number, from: string, to: string, objectiveId?: number) {
        return this.repository.list(spaceId, from, to, objectiveId);
    }

    save(spaceId: number, input: unknown, id?: number) {
        return this.repository.save(spaceId, executionInputSchema.parse(input), id);
    }

    update(spaceId: number, id: number, input: unknown) {
        return this.repository.update(spaceId, id, executionUpdateSchema.parse(input));
    }

    actionWork(spaceId: number, id: number, input: unknown) {
        return this.repository.saveActionWork(spaceId, id, actionWorkUpdateSchema.parse(input));
    }

    continuations(spaceId: number, date: string, sourceDate: string) {
        z.iso.date().parse(date);
        z.iso.date().parse(sourceDate);
        if (sourceDate >= date) {
            throw new RangeError("Source date must precede target date");
        }
        const linked = new Set(this.compassGoals(spaceId, sourceDate).map(link => link.objectiveId));
        const scheduled = new Set(this.schedule(spaceId, sourceDate).filter(goal => goal.scale === Scale.Day && goal.period === sourceDate).map(goal => goal.id));
        const goals = this.planning.read(spaceId, false).goals.filter(goal => linked.has(goal.id) || scheduled.has(goal.id));
        return this.repository.continuationCandidates(spaceId, sourceDate, date, goals);
    }

    continueActions(spaceId: number, input: unknown) {
        const value = continuationInputSchema.parse(input);
        const candidates = this.continuations(spaceId, value.date, value.sourceDate);
        return value.choices.flatMap(choice => {
            const candidate = candidates.find(item => item.kind === choice.kind && item.sourceId === choice.sourceId);
            return candidate ? [this.repository.continueAction(spaceId, value.date, candidate)] : [];
        });
    }

    goalChoices(spaceId: number, date: string, work: WorkState[]) {
        const published = this.planning.read(spaceId, false);
        const draft = published.hasDraft ? this.planning.read(spaceId) : published;
        const evidence = this.repository.goalCompletionEvidence(spaceId, date);

        return { plan: published, ...GoalChoices.select(published, draft, work, evidence, date) };
    }

    schedule(spaceId: number, date: string) {
        return this.planning.read(spaceId, false).goals.filter(goal => {
            if (goal.scale === Scale.Day && goal.period === date) {
                return true;
            }
            if (!goal.schedule) {
                return false;
            }

            const bounds = PlanningCalendar.goalBounds(goal);
            const schedule = { ...goal.schedule, from: goal.schedule.from ?? bounds?.[0] ?? null, to: goal.schedule.to ?? bounds?.[1] ?? null };
            return AchievementEvaluator.isScheduled(schedule, date);
        });
    }

    evaluateTarget(spaceId: number, objectiveId: number, target: Target, date: string, metrics: Metric[]) {
        const [from, to] = AchievementEvaluator.bounds(target, date);
        const values = this.repository.measurements(spaceId, objectiveId, target, from, to);
        const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
        const unit = metrics.find(metric => metric.id === target.metricId)?.unit ?? "次";

        return AchievementEvaluator.calculate(target, values, date, today, unit);
    }

    achievement(spaceId: number, objectiveId: number, date: string, versionId?: number) {
        const goal = this.repository.readGoal(spaceId, objectiveId, versionId);
        const metrics = this.repository.listMetrics(spaceId);
        return (goal.targets ?? []).map(target => this.evaluateTarget(spaceId, objectiveId, target, date, metrics));
    }
}
