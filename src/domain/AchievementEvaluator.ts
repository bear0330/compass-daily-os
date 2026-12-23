import { PlanningCalendar } from "./PlanningCalendar.ts";
import { Aggregate, AchievementStatus, Comparison, EvaluationPeriod, type Achievement, type Target, type Schedule } from "../shared/ExecutionContracts.ts";

export class AchievementEvaluator {
    static bounds(target: Target, date: string): [string, string] {
        switch (target.period) {
            case EvaluationPeriod.Day:
                return [date, date];
            case EvaluationPeriod.Week:
                return PlanningCalendar.weekBounds(date);
            case EvaluationPeriod.Month:
                return PlanningCalendar.monthBounds(date);
            case EvaluationPeriod.Quarter:
                return PlanningCalendar.quarterBounds(date);
            case EvaluationPeriod.Year:
                return PlanningCalendar.yearBounds(date);
            case EvaluationPeriod.Custom:
                return [target.from!, target.to!];
        }
    }

    static isScheduled(schedule: Schedule, date: string) {
        if ((schedule.from && date < schedule.from) || (schedule.to && date > schedule.to)) {
            return false;
        }
        const weekday = ((new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7) + 1;
        return schedule.dates.includes(date) || schedule.weekdays.includes(weekday);
    }

    static calculate(target: Target, values: number[], date: string, today: string, unit: string): Achievement {
        const [from, to] = this.bounds(target, date);
        let actual: number | null = null;
        if (values.length) {
            switch (target.aggregate) {
                case Aggregate.Count:
                case Aggregate.Sum:
                    actual = values.reduce((sum, value) => sum + value, 0);
                    break;
                case Aggregate.Average:
                    actual = values.reduce((sum, value) => sum + value, 0) / values.length;
                    break;
                case Aggregate.Latest:
                case Aggregate.Completion:
                    actual = values[values.length - 1];
                    break;
            }
        }

        let status = AchievementStatus.Missing;
        if (actual !== null) {
            const met = target.comparison === Comparison.AtLeast ? actual >= target.threshold
                : target.comparison === Comparison.AtMost ? actual <= target.threshold
                : actual >= target.threshold && actual <= target.upper!;
            status = met ? AchievementStatus.Achieved : today <= to ? AchievementStatus.Pending : AchievementStatus.NotAchieved;
        }

        return { target, actual, count: values.length, from, to, unit, status };
    }
}
