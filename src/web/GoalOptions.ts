import type { GoalSnapshot, Label } from "../shared/PlanningContracts.ts";

export class GoalOptions {
    static label(goal: GoalSnapshot, labels: Label[] = goal.labels ?? [], includePeriod = false) {
        const names = goal.labelIds.map(id => labels.find(label => label.id === id)?.name ?? goal.labels?.find(label => label.id === id)?.name).filter(Boolean);
        const period = includePeriod && goal.period ? " · " + goal.period : "";

        return goal.title + period + (names.length ? " · " + names.map(name => "[" + name + "]").join(" ") : "");
    }

    static option(goal: GoalSnapshot, labels: Label[] = goal.labels ?? [], includePeriod = false) {
        return { value: goal.id, label: this.label(goal, labels, includePeriod) };
    }
}
