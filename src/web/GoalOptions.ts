import type { GoalSnapshot, Label } from "../shared/PlanningContracts.ts";

export class GoalOptions {
    static tags(goal: GoalSnapshot, labels: Label[] = goal.labels ?? []) {
        const byId = new Map(labels.map(label => [label.id, label.name]));
        const snapshot = new Map((goal.labels ?? []).map(label => [label.id, label.name]));

        return goal.labelIds.map(id => byId.get(id) ?? snapshot.get(id)).filter(Boolean).map(name => "[" + name + "]").join(" ");
    }

    static label(goal: GoalSnapshot, labels: Label[] = goal.labels ?? [], includePeriod = false) {
        const tags = this.tags(goal, labels);
        const period = includePeriod && goal.period ? " · " + goal.period : "";

        return goal.title + period + (tags ? " · " + tags : "");
    }

    static option(goal: GoalSnapshot, labels: Label[] = goal.labels ?? [], includePeriod = false) {
        return { value: goal.id, label: this.label(goal, labels, includePeriod) };
    }
}
