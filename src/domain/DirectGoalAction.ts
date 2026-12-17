import type { ExecutionInput, ExecutionRecord } from "../shared/ExecutionContracts.ts";
import type { GoalSnapshot } from "../shared/PlanningContracts.ts";

export class DirectGoalAction {
    static find(records: ExecutionRecord[], objectiveId: number) {
        return records.find(record => record.directObjectiveId === objectiveId);
    }

    static input(goal: GoalSnapshot, date: string, compassItemIds: number[]): ExecutionInput {
        return { date, title: ("執行" + goal.title).slice(0, 120), content: "", checklist: true, completion: null,
            effortMinutes: null, objectiveIds: [goal.id], measurements: [], compassItemIds };
    }

    static legacyCandidates(records: ExecutionRecord[], goal: GoalSnapshot, itemId: number) {
        return records.filter(record => record.checklist && !record.isCheckIn && record.directObjectiveId == null &&
            (record.dailyObjectiveId === goal.id || (record.dailyObjectiveId == null && record.title === goal.title)) &&
            record.objectiveIds.includes(goal.id) && record.compassItemIds.includes(itemId));
    }
}
