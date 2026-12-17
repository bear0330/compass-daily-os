import { WorkStatus } from "../shared/FocusContracts.ts";
import { Completion, type ExecutionRecord } from "../shared/ExecutionContracts.ts";
import { Forecast, type CheckIn } from "../shared/PlanningContracts.ts";
import type { TimeBlock } from "../shared/TimeBlockContracts.ts";
import { DailyComparisonStatus, type DailyComparison, type DailyComparisonEvidence } from "../shared/DailyComparisonContracts.ts";

type Group = { blocks: TimeBlock[]; evidence: DailyComparisonEvidence[]; actionId: number | null; objectiveId: number | null };

export class DailyComparisonEvaluator {
    static evaluate(date: string, blocks: TimeBlock[], records: ExecutionRecord[], checkIns: CheckIn[], now: Date): DailyComparison {
        const groups = this.groupBlocks(blocks, records);
        const unplanned: DailyComparisonEvidence[] = [];
        const ambiguous: DailyComparisonEvidence[] = [];
        const checkInByEvent = new Map(checkIns.map(item => [item.executionId, item]));

        for (const record of records) {
            if (!this.isEvidence(record)) {
                continue;
            }

            const evidence = this.evidence(record, checkInByEvent.get(record.id));
            const direct = groups.find(group => group.actionId === record.id);
            if (direct) {
                direct.evidence.push(evidence);
                continue;
            }

            const candidates = groups.filter(group => group.objectiveId !== null && record.objectiveIds.includes(group.objectiveId));
            if (candidates.length === 1) {
                candidates[0].evidence.push(evidence);
            } else if (candidates.length > 1) {
                ambiguous.push(evidence);
            } else {
                unplanned.push(evidence);
            }
        }

        const pending = records.flatMap(record => record.checklist && record.completion !== Completion.Done && record.work && [WorkStatus.InProgress, WorkStatus.Waiting, WorkStatus.Review, WorkStatus.Paused].includes(record.work.status) ? [{ id: record.id, title: record.title, work: record.work }] : []);
        return { date, groups: groups.map(group => this.summarize(group, date, now)), unplanned, ambiguous, pending };
    }

    private static groupBlocks(blocks: TimeBlock[], records: ExecutionRecord[]) {
        const groups = new Map<string, Group>();
        const byId = new Map(records.map(record => [record.id, record]));

        for (const block of blocks) {
            const action = block.executionId === null ? undefined : byId.get(block.executionId);
            const directGoal = action?.directObjectiveId ?? null;

            const key = directGoal !== null ? "goal-" + directGoal : block.executionId !== null ? "action-" + block.executionId : block.objectiveId !== null ? "goal-" + block.objectiveId : "block-" + block.id;
            const group = groups.get(key);

            if (group) {
                group.blocks.push(block);
                if (directGoal !== null) {
                    group.actionId = block.executionId;
                }
                continue;
            }

            // A direct action is the day's execution of the goal; ordinary child actions retain their own groups.
            groups.set(key, { blocks: [block], evidence: [], actionId: block.executionId, objectiveId: directGoal ?? (block.executionId === null ? block.objectiveId : action?.dailyObjectiveId ?? null) });
        }
        return [...groups.values()];
    }

    private static isEvidence(record: ExecutionRecord) {
        if (record.checklist && record.completion === null) {
            return record.effortMinutes !== null || Boolean(record.content.trim()) || record.measurements.length > 0;
        }
        return true;
    }

    private static evidence(record: ExecutionRecord, checkIn?: CheckIn): DailyComparisonEvidence {
        return { id: record.id, title: record.title, content: record.content, completion: record.completion,
            effortMinutes: record.effortMinutes, forecast: checkIn?.forecast ?? null, blocker: checkIn?.blocker ?? "", nextAction: checkIn?.nextAction ?? "" };
    }

    private static summarize(group: Group, date: string, now: Date): DailyComparison["groups"][number] {
        const plannedMinutes = group.blocks.reduce((sum, block) => sum + block.durationMinutes, 0);
        const measured = group.evidence.filter(item => item.effortMinutes !== null);
        const actualMinutes = measured.length ? measured.reduce((sum, item) => sum + item.effortMinutes!, 0) : null;
        const unmeasuredCount = group.evidence.length - measured.length;

        return { blocks: group.blocks, status: this.status(group, date, now), plannedMinutes, actualMinutes,
            gapMinutes: actualMinutes === null ? null : actualMinutes - plannedMinutes, unmeasuredCount, evidence: group.evidence };
    }

    private static status(group: Group, date: string, now: Date) {
        const action = group.evidence.find(item => item.id === group.actionId);
        const latestResult = action?.completion != null ? action : [...group.evidence].reverse().find(item => item.completion !== null || item.forecast !== null);
        if (latestResult?.completion === Completion.Done || latestResult?.forecast === Forecast.Completed) {
            return DailyComparisonStatus.Completed;
        }
        if (latestResult?.completion === Completion.NotDone) {
            return DailyComparisonStatus.NotCompleted;
        }
        if (group.evidence.length) {
            return DailyComparisonStatus.Reported;
        }
        if (group.actionId === null && group.objectiveId === null) {
            return DailyComparisonStatus.Unlinked;
        }

        const first = group.blocks[0].startMinute;
        const last = Math.max(...group.blocks.map(block => block.startMinute + block.durationMinutes));
        const start = Date.parse(date + "T00:00:00+08:00");
        const minute = (now.getTime() - start) / 60000;
        if (minute < first) {
            return DailyComparisonStatus.Upcoming;
        }
        return minute >= last ? DailyComparisonStatus.NoReportAfterEnd : DailyComparisonStatus.AwaitingReport;
    }
}
