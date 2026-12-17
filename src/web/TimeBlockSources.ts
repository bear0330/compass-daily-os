import type { Compass } from "../shared/Contracts.ts";
import type { Space } from "../shared/PlanningContracts.ts";
import type { DailyExecutionData } from "./CompassExecution.tsx";
import type { TimeBlockSource } from "./TimeBlockEditor.tsx";
import { DirectGoalAction } from "../domain/DirectGoalAction.ts";
import { GoalOptions } from "./GoalOptions.ts";

export class TimeBlockSources {
    static collect(spaces: Space[], compasses: Map<number, Compass[]>, executions: Map<number, DailyExecutionData>) {
        return spaces.flatMap(space => this.forSpace(space, compasses.get(space.id) ?? [], executions.get(space.id)!));
    }

    private static forSpace(space: Space, compasses: Compass[], data: DailyExecutionData) {
        const labels = new Map(compasses.flatMap(compass => [...compass.items, ...compass.inactiveItems].map(item => [item.id, item.label] as const)));
        const sources: TimeBlockSource[] = [];
        const caption = (items: number[]) => [space.name, ...items.map(id => labels.get(id)).filter(Boolean)].join(" · ");

        for (const goal of data.availableGoals.filter(goal => !DirectGoalAction.find(data.records, goal.id) && (data.links.some(link => link.objectiveId === goal.id) || data.schedule.some(item => item.id === goal.id) || data.focus?.objectiveId === goal.id))) {
            sources.push({ key: "goal-" + goal.id, title: goal.title, caption: [caption(data.links.filter(link => link.objectiveId === goal.id).map(link => link.itemId)), GoalOptions.tags(goal, data.labels)].filter(Boolean).join(" · "), spaceId: space.id, objectiveId: goal.id, executionId: null });
        }
        for (const record of data.records.filter(record => record.checklist)) {
            sources.push({ key: "action-" + record.id, title: record.title || "今日行動", caption: caption(record.compassItemIds), spaceId: space.id, objectiveId: record.directObjectiveId ?? record.dailyObjectiveId ?? record.objectiveIds[0] ?? null, executionId: record.id });
        }

        return sources;
    }
}
