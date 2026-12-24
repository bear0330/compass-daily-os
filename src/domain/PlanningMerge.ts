import { FieldType, type FieldAssignment } from "../shared/CustomFieldContracts.ts";
import type { Goal, PlanContent } from "../shared/PlanningContracts.ts";
import { ConcurrentMerge, type KnownVersions } from "./ConcurrentMerge.ts";

type FieldAnswer = FieldAssignment["values"][number];

/** Something the owner should look at: a text that holds two versions, or a goal renamed on both sides. */
export type PlanningOverlap = { name: string; field: string | null } | { name: string; otherTitle: string };

/** Reapplies one editor's unsaved planning changes to the latest saved plan. */
export class PlanningMerge {
    /** Values in one group only make sense together, so they always come from the same side. */
    private static readonly groups: (keyof Goal)[][] = [
        ["title"], ["dimensionId"], ["scale", "period"], ["deadline", "deadlineAt", "deadlineKind"], ["position"], ["schedule"], ["targets"],
    ];
    readonly overlaps: PlanningOverlap[] = [];

    apply(known: KnownVersions<PlanContent>, local: PlanContent, latest: PlanContent): PlanContent {
        const goals = ConcurrentMerge.items(this.pick(known, content => content.goals), local.goals, latest.goals, {
            id: goal => goal.id,
            merge: (versions, localGoal, latestGoal) => this.mergeGoal(versions, localGoal, latestGoal),
        });

        const keys = new Set([...Object.keys(latest.collectionFields), ...Object.keys(local.collectionFields)]);
        const collectionFields = Object.fromEntries([...keys].map(key => {
            const read = (content: PlanContent) => content.collectionFields[key] ?? [];
            return [key, this.mergeAssignments(null, this.pick(known, read), read(local), read(latest))];
        }));

        return { goals: this.connectParents(goals, known, local.goals, latest.goals), collectionFields };
    }

    private pick<T, V>(known: KnownVersions<T>, read: (value: T) => V): KnownVersions<V> {
        return { base: read(known.base), attempted: known.attempted && read(known.attempted) };
    }

    private mergeGoal(known: KnownVersions<Goal>, local: Goal, latest: Goal): Goal {
        const choices = PlanningMerge.groups.flatMap(group => {
            const read = (goal: Goal) => group.map(key => goal[key] ?? null);
            const source = ConcurrentMerge.prefersLocal(this.pick(known, read), read(local), read(latest)) ? local : latest;

            return group.map(key => [key, source[key]]);
        });
        const value: Goal = { ...latest, ...Object.fromEntries(choices) };

        const seenTitles = [known.base.title, known.attempted?.title, value.title];
        if (!seenTitles.includes(latest.title)) {
            this.overlaps.push({ name: value.title, otherTitle: latest.title });
        }

        const description = ConcurrentMerge.text(this.pick(known, goal => goal.description), local.description, latest.description);
        if (description.combined) {
            this.overlaps.push({ name: value.title, field: null });
        }

        return {
            ...value,
            description: description.text,
            labelIds: ConcurrentMerge.list(known.base.labelIds, local.labelIds, latest.labelIds),
            customFields: this.mergeAssignments(value.title, this.pick(known, goal => goal.customFields ?? []), local.customFields ?? [], latest.customFields ?? []),
        };
    }

    /** goalTitle is null for the fields of a planning collection. */
    private mergeAssignments(goalTitle: string | null, known: KnownVersions<FieldAssignment[]>, local: FieldAssignment[], latest: FieldAssignment[]) {
        return ConcurrentMerge.items(known, local, latest, {
            id: assignment => assignment.definition.id,
            merge: (versions, localAssignment, latestAssignment) => {
                const definitions = this.pick(versions, assignment => assignment.definition);
                const { definition } = ConcurrentMerge.prefersLocal(definitions, localAssignment.definition, latestAssignment.definition) ? localAssignment : latestAssignment;
                const values = ConcurrentMerge.items(this.pick(versions, assignment => assignment.values), localAssignment.values, latestAssignment.values, {
                    id: answer => answer.fieldId,
                    merge: (answers, localAnswer, latestAnswer) => {
                        const field = definition.fields.find(item => item.id === localAnswer.fieldId);
                        return field?.type === FieldType.Multiline
                            ? this.mergeLongAnswer({ name: goalTitle ?? definition.name, field: field.title }, answers, localAnswer, latestAnswer)
                            : ConcurrentMerge.prefersLocal(answers, localAnswer, latestAnswer) ? localAnswer : latestAnswer;
                    },
                });

                return { definition, values };
            },
        });
    }

    private mergeLongAnswer(place: PlanningOverlap, known: KnownVersions<FieldAnswer>, local: FieldAnswer, latest: FieldAnswer): FieldAnswer {
        const read = (answer: FieldAnswer) => String(answer.value ?? "");
        const { text, combined } = ConcurrentMerge.text(this.pick(known, read), read(local), read(latest));
        if (combined) {
            this.overlaps.push(place);
        }

        return { ...latest, value: text };
    }

    /** Applies this editor's parent changes, keeping every referenced parent and never closing a loop. */
    private connectParents(merged: Goal[], known: KnownVersions<PlanContent>, local: Goal[], latest: Goal[]) {
        const index = (goals: Goal[] = []) => new Map(goals.map(goal => [goal.id, goal]));
        const [goals, bases, attempts, locals, latests] = [merged, known.base.goals, known.attempted?.goals, local, latest].map(index);
        const include = (id: number | null) => {
            for (let next = id; next !== null && !goals.has(next); next = goals.get(next)!.parentId) {
                goals.set(next, (latests.get(next) ?? locals.get(next))!);
            }
        };

        for (const goal of goals.values()) {
            include(goal.parentId);
        }

        for (const goal of merged) {
            const localGoal = locals.get(goal.id);
            const latestGoal = latests.get(goal.id);
            if (!localGoal || !latestGoal) {
                continue;
            }

            const versions = { base: (bases.get(goal.id) ?? latestGoal).parentId, attempted: attempts.get(goal.id)?.parentId };
            if (!ConcurrentMerge.prefersLocal(versions, localGoal.parentId, latestGoal.parentId)) {
                continue;
            }

            include(localGoal.parentId);
            if (!this.descendsFrom(goals, localGoal.parentId, goal.id)) {
                goals.set(goal.id, { ...goal, parentId: localGoal.parentId });
            }
        }

        return [...goals.values()];
    }

    private descendsFrom(goals: Map<number, Goal>, id: number | null, ancestorId: number) {
        for (let next = id; next !== null; next = goals.get(next)!.parentId) {
            if (next === ancestorId) {
                return true;
            }
        }

        return false;
    }
}
