import { Completion, type ExecutionRecord } from "../shared/ExecutionContracts.ts";
import { WorkStatus, type WorkState } from "../shared/FocusContracts.ts";
import type { GoalSnapshot, PlanningState } from "../shared/PlanningContracts.ts";

export class GoalChoices {
    static available(published: PlanningState, draft: PlanningState, work: WorkState[], records: ExecutionRecord[]) {
        const draftIds = new Set(draft.goals.map(goal => goal.id));
        const completed = new Set(work.filter(state => state.status === WorkStatus.Completed).map(state => state.objectiveId));

        for (const goal of published.goals) {
            if (records.some(record => this.isCompletedGoal(record, goal))) {
                completed.add(goal.id);
            }
        }

        return published.goals.filter(goal => (!draft.hasDraft || draftIds.has(goal.id)) && !completed.has(goal.id));
    }

    private static isCompletedGoal(record: ExecutionRecord, goal: GoalSnapshot) {
        return record.completion === Completion.Done && (record.dailyObjectiveId === goal.id ||
            (record.checklist && record.objectiveIds.includes(goal.id) && record.title === goal.title));
    }
}
