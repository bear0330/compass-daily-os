import { Completion } from "../shared/ExecutionContracts.ts";
import { WorkStatus, type WorkState } from "../shared/FocusContracts.ts";
import { Scale, type GoalSnapshot, type PlanningState } from "../shared/PlanningContracts.ts";

export type GoalCompletionEvidence = {
    objectiveId: number; date: string; title: string; dailyObjectiveId: number | null; directObjectiveId?: number | null; completion: Completion | null;
};

export class GoalChoices {
    static select(published: PlanningState, draft: PlanningState, work: WorkState[], evidence: GoalCompletionEvidence[], date: string) {
        const draftIds = new Set(draft.goals.map(goal => goal.id));
        const completed = new Set(work.filter(state => state.status === WorkStatus.Completed).map(state => state.objectiveId));

        const byGoal = new Map<number, GoalCompletionEvidence[]>();

        for (const record of evidence) {
            const items = byGoal.get(record.objectiveId) ?? [];
            items.push(record);
            byGoal.set(record.objectiveId, items);
        }

        const pendingRemoval = draft.hasDraft && published.goals.some(goal => !draftIds.has(goal.id));
        const ids = published.goals.filter(goal => (!draft.hasDraft || draftIds.has(goal.id)) &&
            !completed.has(goal.id) && !this.isCompleted(goal, byGoal.get(goal.id) ?? [], date)).map(goal => goal.id);

        return { ids, pendingRemoval };
    }

    private static isCompleted(goal: GoalSnapshot, records: GoalCompletionEvidence[], date: string) {
        const latest = records.find(record => {
            if (record.directObjectiveId != null) {
                return record.directObjectiveId === goal.id && (goal.scale === Scale.Day || goal.schedule != null || !(goal.targets?.length)) &&
                    (!goal.schedule || record.date === date);
            }

            return (record.dailyObjectiveId !== null ? record.dailyObjectiveId === goal.id : record.title === goal.title) &&
                (!goal.schedule || record.date === date);
        });

        return latest?.completion === Completion.Done;
    }
}
