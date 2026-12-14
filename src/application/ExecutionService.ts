import { executionInputSchema, metricInputSchema, compassGoalInputSchema } from "../shared/ExecutionContracts.ts";
import { AchievementEvaluator } from "../domain/AchievementEvaluator.ts";
import { ExecutionRepository } from "../infrastructure/ExecutionRepository.ts";
import { PlanningService } from "./PlanningService.ts";
import { Scale } from "../shared/PlanningContracts.ts";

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

    unlinkCompassGoal(spaceId: number, id: number) {
        this.repository.unlinkCompassGoal(spaceId, id);
        return { id };
    }

    list(spaceId: number, from: string, to: string, objectiveId?: number) {
        return this.repository.list(spaceId, from, to, objectiveId);
    }

    save(spaceId: number, input: unknown, id?: number) {
        return this.repository.save(spaceId, executionInputSchema.parse(input), id);
    }

    schedule(spaceId: number, date: string) {
        return this.planning.read(spaceId, false).goals.filter(goal =>
            (goal.scale === Scale.Day && goal.period === date) || (goal.schedule && AchievementEvaluator.isScheduled(goal.schedule, date)));
    }

    achievement(spaceId: number, objectiveId: number, date: string, versionId?: number) {
        const goal = this.repository.readGoal(spaceId, objectiveId, versionId);
        const metrics = this.repository.listMetrics(spaceId);
        const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
        return (goal.targets ?? []).map(target => {
            const [from, to] = AchievementEvaluator.bounds(target, date);
            const values = this.repository.measurements(spaceId, objectiveId, target, from, to);
            const unit = metrics.find(metric => metric.id === target.metricId)?.unit ?? "次";
            return AchievementEvaluator.calculate(target, values, date, today, unit);
        });
    }
}
