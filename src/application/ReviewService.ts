import type { PersonalDailyService } from "./PersonalDailyService.ts";
import type { BottleneckService } from "./BottleneckService.ts";
import type { AwarenessService } from "./AwarenessService.ts";
import type { TimeBlockService } from "./TimeBlockService.ts";
import { Completion, EvaluationPeriod } from "../shared/ExecutionContracts.ts";
import { reviewUpdateSchema, type ReviewPeriod, type ReviewSummary } from "../shared/ReviewContracts.ts";
import { StructuredValue } from "../shared/StructuredValue.ts";
import { EditConflict } from "../domain/EditConflict.ts";
import { ReviewDraft } from "../domain/ReviewDraft.ts";
import { PlanningCalendar } from "../domain/PlanningCalendar.ts";
import { ReviewCalendar } from "../domain/ReviewCalendar.ts";
import { AchievementEvaluator } from "../domain/AchievementEvaluator.ts";
import { PlanningService } from "./PlanningService.ts";
import { ExecutionService } from "./ExecutionService.ts";
import { WorkspaceService } from "./WorkspaceService.ts";
import { FocusService } from "./FocusService.ts";
import { CustomFieldService } from "./CustomFieldService.ts";
import { ReviewRepository } from "../infrastructure/ReviewRepository.ts";

export class ReviewService {
    constructor(
        private readonly repository: ReviewRepository,
        private readonly planning: PlanningService,
        private readonly execution: ExecutionService,
        private readonly workspace: WorkspaceService,
        private readonly focus: FocusService,
        private readonly customFields: CustomFieldService,
        private readonly timeBlocks: TimeBlockService,
        private readonly personalDaily: PersonalDailyService,
        private readonly awareness: AwarenessService,
        private readonly bottlenecks: BottleneckService,
    ) {}

    summary(spaceId: number, period: ReviewPeriod, date: string): ReviewSummary {
        const [from, to] = ReviewCalendar.bounds(period, date);
        const plan = this.planning.read(spaceId, false);
        const records = this.execution.list(spaceId, from, to).filter(record => !record.checklist || record.completion === Completion.Done);
        const days = this.workspace.listDaily(spaceId, from, PlanningCalendar.addDays(to, 1), 366);
        const linked = new Set(records.flatMap(record => record.objectiveIds));
        const metrics = this.execution.metrics(spaceId);
        const goals = plan.goals.flatMap(goal => {
            const bounds = PlanningCalendar.goalBounds(goal);
            const start = goal.schedule?.from ?? bounds?.[0] ?? from;
            const end = goal.schedule?.to ?? bounds?.[1] ?? to;
            const first = start > from ? start : from;
            const last = end < to ? end : to;
            if (first > last && !linked.has(goal.id)) {
                return [];
            }

            const achievements = (goal.targets ?? []).flatMap(target => {
                const results = [];
                if (target.period === EvaluationPeriod.Custom) {
                    const [targetFrom, targetTo] = AchievementEvaluator.bounds(target, date);
                    return targetFrom <= to && targetTo >= from ? [this.execution.evaluateTarget(spaceId, goal.id, target, date, metrics)] : [];
                }

                let cursor = first;
                while (cursor <= last) {
                    const [targetFrom, targetTo] = AchievementEvaluator.bounds(target, cursor);
                    if (targetFrom <= last && targetTo >= first) {
                        results.push(this.execution.evaluateTarget(spaceId, goal.id, target, cursor, metrics));
                    }
                    cursor = PlanningCalendar.addDays(targetTo, 1);
                }
                return results;
            });

            return [{ goal, achievements }];
        });

        const effort = records.filter(record => record.effortMinutes !== null);
        return {
            period, from, to, note: this.repository.read(spaceId, period, from),
            recordedDays: new Set([...days.map(day => day.date), ...records.map(record => record.date)]).size,
            completedEvents: records.filter(record => record.completion === Completion.Done).length,
            recordedEvents: records.length,
            effortMinutes: effort.length ? effort.reduce((sum, record) => sum + record.effortMinutes!, 0) : null,
            goals, records,
        };
    }

    summaryPersonal(period: ReviewPeriod, date: string): ReviewSummary {
        const [from, to] = ReviewCalendar.bounds(period, date);
        const spaces = this.planning.listSpaces();
        const summaries = spaces.map(space => ({ space, summary: this.summary(space.id, period, date) }));
        const goals = summaries.flatMap(({ space, summary }) => summary.goals.map(goal => ({ ...goal, spaceId: space.id, spaceName: space.name })));
        const records = summaries.flatMap(({ space, summary }) => summary.records.map(record => ({ ...record, spaceId: space.id, spaceName: space.name })));
        const measured = records.filter(record => record.effortMinutes !== null);
        const recordedDays = this.personalDaily.list(from, PlanningCalendar.addDays(to, 1), 366).length;

        return { period, from, to, note: this.repository.read(null, period, from), recordedDays,
            completedEvents: records.filter(record => record.completion === Completion.Done).length,
            recordedEvents: records.length, effortMinutes: measured.length ? measured.reduce((sum, record) => sum + record.effortMinutes!, 0) : null,
            goals, records };
    }

    exportPersonal(period: ReviewPeriod, date: string) {
        const [from, to] = ReviewCalendar.bounds(period, date);
        const days = this.personalDaily.list(from, PlanningCalendar.addDays(to, 1), 366);
        return { formatVersion: 2, exportedAt: new Date().toISOString(), from, to,
            days: days.map(({ date: day }) => ({ ...this.personalDaily.read(day), timeBlocks: this.timeBlocks.listPersonal(day), awarenessNotes: this.awareness.readDay(day).notes })),
            awarenessThemes: this.awareness.listThemes(),
            reviews: this.repository.list(null, from, to),
            spaces: this.planning.listSpaces().map(space => this.exportSpace(space.id, period, date)),
        };
    }

    save(spaceId: number | null, input: unknown) {
        const { period, date, expected, value } = reviewUpdateSchema.parse(input);
        const [from, to] = ReviewCalendar.bounds(period, date);
        if (!StructuredValue.equals(ReviewDraft.of(this.repository.read(spaceId, period, from)), expected)) {
            throw new EditConflict("Period review");
        }

        return this.repository.save(spaceId, period, from, to, value);
    }

    exportSpace(spaceId: number, period: ReviewPeriod, date: string) {
        const [from, to] = ReviewCalendar.bounds(period, date);
        const plan = this.planning.read(spaceId, false);
        const space = this.planning.listSpaces().find(item => item.id === spaceId)!;
        const dates = this.workspace.listDaily(spaceId, from, PlanningCalendar.addDays(to, 1), 366);
        const records = this.execution.list(spaceId, from, to);
        const checkpoints = this.focus.listCheckpoints(spaceId, from, to);
        const focusDates = new Set([...dates.map(item => item.date), ...records.map(item => item.date), ...checkpoints.map(item => item.date)]);
        for (let cursor = from; cursor <= to; cursor = PlanningCalendar.addDays(cursor, 1)) {
            focusDates.add(cursor);
        }

        return {
            formatVersion: 1, exportedAt: new Date().toISOString(), space, from, to,
            compasses: this.workspace.listCompasses(spaceId),
            spaceFields: this.customFields.readSpace(spaceId),
            fieldSets: this.customFields.list(),
            plan, draft: this.planning.read(spaceId), horizon: this.planning.readHorizon(spaceId), bottlenecks: this.bottlenecks.list(spaceId),
            versions: plan.versions.map(version => this.planning.readVersion(spaceId, version.id)),
            metrics: this.execution.metrics(spaceId),
            dailyEntries: dates.map(item => this.workspace.readDaily(spaceId, item.date)),
            compassGoals: dates.flatMap(item => this.execution.compassGoals(spaceId, item.date)),
            records, checkpoints,
            timeBlocks: this.timeBlocks.list(spaceId, from, to),
            dailyFocus: [...focusDates].sort().map(day => ({ date: day, ...this.focus.read(spaceId, day) })).filter(item => item.focus || item.checkIns.length),
            resumePoints: this.focus.listResumePoints(spaceId),
            workStates: plan.goals.flatMap(goal => this.focus.listWorkStates(spaceId, goal.id)),
            reviews: this.repository.list(spaceId, from, to),
        };
    }
}
