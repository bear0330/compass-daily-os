import { Scale, type Goal } from "../shared/PlanningContracts.ts";
import type { Bottleneck, BottleneckPeriod } from "../shared/BottleneckContracts.ts";
import { PlanningCalendar } from "./PlanningCalendar.ts";

/** A space's bottlenecks in the order they were in force; a week refines the month it begins in. */
export class BottleneckTimeline {
    static readonly scales: BottleneckPeriod["scale"][] = [Scale.Month, Scale.Week];

    /** Latest first. */
    private readonly entries: Bottleneck[];

    private static describePlacement({ id, title, scale, period }: Goal) {
        return JSON.stringify([id, title, scale, period]);
    }

    private static compare(left: BottleneckPeriod, right: BottleneckPeriod) {
        return left.period.localeCompare(right.period) || this.scales.indexOf(left.scale) - this.scales.indexOf(right.scale);
    }

    static covers(scale: Scale): scale is BottleneckPeriod["scale"] {
        return this.scales.some(item => item === scale);
    }

    /** The owner decides for the period under way and the one that follows; later ones wait until they come closer. */
    static isDue({ scale, period }: BottleneckPeriod, today: string) {
        const [from, to] = PlanningCalendar.scaleBounds(scale, today)!;
        return period === from || period === PlanningCalendar.addDays(to, 1);
    }

    constructor(entries: Bottleneck[]) {
        this.entries = [...entries].sort((left, right) => BottleneckTimeline.compare(right, left));
    }

    find({ scale, period }: BottleneckPeriod) {
        return this.entries.find(entry => entry.scale === scale && entry.period === period);
    }

    findPrevious(target: BottleneckPeriod) {
        return this.entries.find(entry => BottleneckTimeline.compare(entry, target) < 0);
    }

    /** The latest bottleneck confirmed for the week or month containing the date. */
    findCurrent(date: string) {
        const earliest = [PlanningCalendar.weekStart(date), PlanningCalendar.monthBounds(date)[0]].sort()[0];
        return this.entries.find(entry => entry.period >= earliest && entry.period <= date);
    }

    /** Due periods that receive a new or renamed goal but have no bottleneck yet. */
    listMissing(published: Goal[], goals: Goal[], today: string): BottleneckPeriod[] {
        const known = new Set(published.map(goal => BottleneckTimeline.describePlacement(goal)));
        const periods = new Map<string, BottleneckPeriod>();

        for (const goal of goals) {
            const { scale, period } = goal;
            if (!BottleneckTimeline.covers(scale) || period === null || known.has(BottleneckTimeline.describePlacement(goal))) {
                continue;
            }

            const target: BottleneckPeriod = { scale, period };
            if (BottleneckTimeline.isDue(target, today) && !this.find(target)) {
                periods.set(scale + ":" + period, target);
            }
        }

        return [...periods.values()].sort((left, right) => BottleneckTimeline.compare(left, right));
    }
}
