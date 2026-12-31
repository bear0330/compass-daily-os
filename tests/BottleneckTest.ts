import test from "node:test";
import assert from "node:assert/strict";
import { BottleneckTimeline } from "../src/domain/BottleneckTimeline.ts";
import type { Bottleneck, BottleneckPeriod } from "../src/shared/BottleneckContracts.ts";
import { Scale, type Goal } from "../src/shared/PlanningContracts.ts";

const month = (period: string): BottleneckPeriod => ({ scale: Scale.Month, period });
const week = (period: string): BottleneckPeriod => ({ scale: Scale.Week, period });
const entry = (target: BottleneckPeriod, content: string): Bottleneck => ({ ...target, id: 1, content, evidence: "Facts", nextAction: "Step", change: null, updatedAt: "2027-01-01T00:00:00Z" });
const goal = (id: number, target: BottleneckPeriod, title = "Goal " + id): Goal => ({ ...target, id, title, description: "", dimensionId: null, parentId: null, deadline: null, labelIds: [], position: id });

test("A month's bottleneck passes to its weeks, and the last week passes it on to the next month", () => {
    const timeline = new BottleneckTimeline([entry(week("2027-02-01"), "February week"), entry(week("2027-01-25"), "Last January week"), entry(month("2027-02-01"), "February"), entry(month("2027-01-01"), "January"), entry(week("2026-12-28"), "Year end")]);

    assert.equal(timeline.findPrevious(week("2027-01-04"))?.content, "January", "The first full week starts from the month");
    assert.equal(timeline.findPrevious(month("2027-02-01"))?.content, "Last January week");
    assert.equal(timeline.findPrevious(week("2027-02-01"))?.content, "February", "A week starting with the month follows the month");
    assert.equal(timeline.findPrevious(week("2026-12-28")), undefined, "The first bottleneck has nothing to compare with");
});

test("A day works against the latest bottleneck of its week or month and never an older one", () => {
    const timeline = new BottleneckTimeline([entry(month("2027-01-01"), "January"), entry(week("2027-01-11"), "Second week")]);

    assert.equal(timeline.findCurrent("2027-01-08")?.content, "January");
    assert.equal(timeline.findCurrent("2027-01-14")?.content, "Second week");
    assert.equal(timeline.findCurrent("2027-01-20")?.content, "Second week", "It stays in force until the owner confirms another one");
    assert.equal(timeline.findCurrent("2027-02-10"), undefined, "An unplanned month does not inherit it silently");
});

test("Publishing asks only for near periods that receive a new or renamed goal", () => {
    const timeline = new BottleneckTimeline([entry(week("2026-12-28"), "Year end")]);
    const published = [goal(1, month("2026-12-01"))];
    const goals = [
        goal(1, month("2026-12-01")), goal(2, month("2027-01-01")), goal(3, month("2027-02-01")),
        goal(4, week("2026-12-28")), goal(5, week("2027-01-04")), goal(6, week("2027-01-04")), goal(7, week("2027-01-11")),
    ];

    assert.deepEqual(timeline.listMissing(published, goals, "2026-12-31"), [month("2027-01-01"), week("2027-01-04")]);
    assert.deepEqual(timeline.listMissing(goals, goals, "2026-12-31"), [], "An unchanged plan is never held back");
    assert.deepEqual(timeline.listMissing(published, [goal(1, month("2026-12-01"), "New direction")], "2026-12-31"), [month("2026-12-01")]);
});
