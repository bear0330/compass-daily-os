import test from "node:test";
import assert from "node:assert/strict";
import { AchievementEvaluator } from "../src/domain/AchievementEvaluator.ts";
import { HorizonRoadmap } from "../src/domain/HorizonRoadmap.ts";
import { PlanningCalendar } from "../src/domain/PlanningCalendar.ts";
import { ReviewCalendar } from "../src/domain/ReviewCalendar.ts";
import { Aggregate, Comparison, EvaluationPeriod } from "../src/shared/ExecutionContracts.ts";
import { ReviewPeriod } from "../src/shared/ReviewContracts.ts";
import { Scale, type Goal } from "../src/shared/PlanningContracts.ts";

test("A quarter goal, its target and its review cover the same days", () => {
    const target = { metricId: null, aggregate: Aggregate.Count, period: EvaluationPeriod.Quarter, comparison: Comparison.AtLeast, threshold: 1, upper: null, from: null, to: null };
    const quarters = [["2028-02-29", "2028-01-01", "2028-03-31"], ["2028-04-01", "2028-04-01", "2028-06-30"], ["2028-08-15", "2028-07-01", "2028-09-30"], ["2028-12-31", "2028-10-01", "2028-12-31"]];

    for (const [date, from, to] of quarters) {
        assert.deepEqual(PlanningCalendar.goalBounds({ scale: Scale.Quarter, period: from }), [from, to]);
        assert.deepEqual(AchievementEvaluator.bounds(target, date), [from, to]);
        assert.deepEqual(ReviewCalendar.bounds(ReviewPeriod.Quarter, date), [from, to]);
    }
});

test("The four quarters of a year are published together and begin on their first day", () => {
    const keys = PlanningCalendar.periods(Scale.Quarter, 2028, 1).map(({ period }) => PlanningCalendar.setKey({ scale: Scale.Quarter, period }));

    assert.deepEqual(keys, Array(4).fill("quarter:2028"));
    assert.throws(() => PlanningCalendar.setKey({ scale: Scale.Quarter, period: "2028-02-01" }), RangeError, "A quarter cannot begin in its second month");
});

test("The way to the horizon shows each dimension's yearly goals and exposes a dimension without a destination", () => {
    const goal = (id: number, values: Partial<Goal>): Goal => ({ id, title: "Goal " + id, description: "", dimensionId: 1, parentId: null, scale: Scale.Year, period: "2027-01-01", deadline: null, labelIds: [], position: id, ...values });
    const goals = [goal(1, {}), goal(2, { scale: Scale.SevenYears, period: null }), goal(3, { period: "2034-01-01" }), goal(4, { dimensionId: null, period: "2026-01-01" })];

    const roadmap = new HorizonRoadmap(goals, [{ id: 1, name: "Health" }, { id: 2, name: "Family" }], "2026-12-23", "2033-12-31");
    const [health, family, unclassified] = roadmap.rows;

    assert.deepEqual(roadmap.years, [2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033]);
    assert.deepEqual(health.years.map(items => items.map(item => item.id)), [[], [1], [], [], [], [], [], []], "Goals beyond the horizon stay out");
    assert.deepEqual(health.destination.map(item => item.id), [2]);
    assert.deepEqual(family.destination, [], "A dimension without goals remains visible");
    assert.deepEqual([unclassified.dimension, unclassified.years[0][0].id], [null, 4], "Unclassified goals are not hidden");
});

test("Remaining time counts whole months until the fixed end date", () => {
    assert.equal(HorizonRoadmap.remainingMonths("2026-12-23", "2033-12-31"), 84);
    assert.equal(HorizonRoadmap.remainingMonths("2026-12-23", "2027-01-22"), 0);
    assert.equal(HorizonRoadmap.remainingMonths("2034-01-01", "2033-12-31"), -1, "A passed horizon is not extended");
});
