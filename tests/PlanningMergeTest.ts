import test from "node:test";
import assert from "node:assert/strict";
import { ConcurrentMerge } from "../src/domain/ConcurrentMerge.ts";
import { HorizonDraft } from "../src/domain/HorizonDraft.ts";
import { PlanningMerge } from "../src/domain/PlanningMerge.ts";
import { FieldType, type FieldAssignment } from "../src/shared/CustomFieldContracts.ts";
import { Scale, type Goal, type PlanContent } from "../src/shared/PlanningContracts.ts";

class Plan {
    static goal(id: number, changes: Partial<Goal> = {}): Goal {
        return { id, title: "Goal " + id, description: "", dimensionId: null, parentId: null, scale: Scale.Unscheduled, period: null, deadline: null, labelIds: [], position: 0, ...changes };
    }

    static of(...goals: Goal[]): PlanContent {
        return { goals, collectionFields: {} };
    }

    static merge(base: PlanContent, local: PlanContent, latest: PlanContent, attempted?: PlanContent) {
        const merge = new PlanningMerge();
        const { goals, collectionFields } = merge.apply({ base, attempted }, local, latest);

        return { goals: new Map(goals.map(goal => [goal.id, goal])), collectionFields, overlaps: merge.overlaps };
    }
}

test("Different changes to one goal are combined, and a date stays with its scale", () => {
    const base = Plan.goal(1, { labelIds: [1] });
    const local = { ...base, scale: Scale.Year, period: "2027-01-01", labelIds: [1, 2] };
    const latest = { ...base, scale: Scale.Day, period: "2026-12-25", description: "Assistant's note", deadline: "2027-03-01", labelIds: [1, 3] };

    const { goals, overlaps } = Plan.merge(Plan.of(base), Plan.of(local), Plan.of(latest));
    assert.deepEqual(JSON.parse(JSON.stringify(goals.get(1))), { ...latest, scale: Scale.Year, period: "2027-01-01", labelIds: [1, 3, 2], customFields: [] });
    assert.deepEqual(overlaps, []);
});

test("A goal renamed on both sides keeps this editor's title and reports the other", () => {
    const { goals, overlaps } = Plan.merge(Plan.of(Plan.goal(1)), Plan.of(Plan.goal(1, { title: "Mine" })), Plan.of(Plan.goal(1, { title: "Theirs" })));

    assert.equal(goals.get(1)!.title, "Mine");
    assert.deepEqual(overlaps, [{ name: "Mine", otherTitle: "Theirs" }]);
});

test("Removals on both sides apply unless the other side still works on the goal", () => {
    const base = Plan.of(Plan.goal(1), Plan.goal(2), Plan.goal(3), Plan.goal(4));
    const local = Plan.of(Plan.goal(2), Plan.goal(3, { description: "Still needed" }), Plan.goal(5, { parentId: 2 }));
    const latest = Plan.of(Plan.goal(1), Plan.goal(4), Plan.goal(6, { parentId: 4 }));

    const { goals } = Plan.merge(base, local, latest);
    assert.deepEqual([...goals.keys()].sort(), [2, 3, 4, 5, 6], "Only goal 1, removed here and unused elsewhere, disappears");
    assert.equal(goals.get(3)!.description, "Still needed");
});

test("Parents changed on both sides never form a loop", () => {
    const base = Plan.of(Plan.goal(1), Plan.goal(2));
    const { goals } = Plan.merge(base, Plan.of(Plan.goal(1, { parentId: 2 }), Plan.goal(2)), Plan.of(Plan.goal(1), Plan.goal(2, { parentId: 1 })));

    assert.equal(goals.get(1)!.parentId, null);
    assert.equal(goals.get(2)!.parentId, 1);
});

test("Undoing work after an unanswered save does not bring it back", () => {
    const base = Plan.of(Plan.goal(1));
    const attempted = Plan.of(Plan.goal(1, { deadline: "2027-01-01" }), Plan.goal(2));

    const { goals } = Plan.merge(base, base, attempted, attempted);
    assert.deepEqual([...goals.keys()], [1]);
    assert.equal(goals.get(1)!.deadline, null);
});

test("Long custom answers keep both texts while other answers keep this editor's choice", () => {
    const field = (id: number, type: FieldType) => ({ id, type, title: "Question " + id, description: "", options: [], position: id });
    const definition = { id: 1, name: "Assessment", description: "", fields: [field(1, FieldType.Multiline), field(2, FieldType.Number)] };
    const answers = (text: string, number: number): FieldAssignment[] => [{ definition, values: [{ fieldId: 1, value: text }, { fieldId: 2, value: number }] }];
    const content = (fields: FieldAssignment[]) => ({ goals: [], collectionFields: { year: fields } });

    const { collectionFields, overlaps } = Plan.merge(content(answers("", 0)), content(answers("Mine", 1)), content(answers("Theirs", 2)));
    assert.deepEqual(collectionFields.year, answers("Theirs" + ConcurrentMerge.divider + "Mine", 1));
    assert.deepEqual(overlaps, [{ name: "Assessment", field: "Question 1" }]);
});

test("An end date fixed in another window stays fixed until the owner moves it again", () => {
    const base = HorizonDraft.of(null);
    const { value, combined } = HorizonDraft.merge({ base }, { ...base, endDate: "2033-12-31", yearVision: "Mine" }, { ...base, endDate: "2032-06-30" });

    assert.deepEqual(value, { endDate: "2032-06-30", yearVision: "Mine", weekVision: "" });
    assert.deepEqual(combined, ["endDate"]);
});
