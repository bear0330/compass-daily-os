import { Scale, type Dimension, type Goal } from "../shared/PlanningContracts.ts";
import { HORIZON_YEARS } from "../shared/HorizonContracts.ts";
import { PlanningCalendar } from "./PlanningCalendar.ts";

type HorizonRow = { dimension: Dimension | null; years: Goal[][]; destination: Goal[] };

/** Arranges yearly goals by dimension on the way from a date to the fixed horizon. */
export class HorizonRoadmap {
    readonly years: number[];
    readonly rows: HorizonRow[];

    constructor(goals: Goal[], dimensions: Dimension[], date: string, endDate: string) {
        const firstYear = Number(date.slice(0, 4));
        const length = Math.max(0, Number(endDate.slice(0, 4)) - firstYear + 1);
        this.years = Array.from({ length }, (_unused, index) => firstYear + index);

        const active = dimensions.filter(dimension => !dimension.archived).sort((a, b) => (a.position ?? a.id) - (b.position ?? b.id) || a.id - b.id);
        const known = new Set(active.map(dimension => dimension.id));
        this.rows = active.map(dimension => this.createRow(dimension, goals.filter(goal => goal.dimensionId === dimension.id)));

        const unclassified = this.createRow(null, goals.filter(goal => goal.dimensionId === null || !known.has(goal.dimensionId)));
        if (unclassified.destination.length || unclassified.years.some(items => items.length)) {
            this.rows.push(unclassified);
        }
    }

    static suggestEnd(date: string) {
        return PlanningCalendar.date(Number(date.slice(0, 4)) + HORIZON_YEARS, 12, 31);
    }

    /** Whole months left; negative once the horizon has passed. */
    static remainingMonths(date: string, endDate: string) {
        const [year, month, day] = date.split("-").map(Number);
        const [endYear, endMonth, endDay] = endDate.split("-").map(Number);

        return (endYear - year) * 12 + endMonth - month - (endDay < day ? 1 : 0);
    }

    private createRow(dimension: Dimension | null, goals: Goal[]): HorizonRow {
        const ordered = [...goals].sort((a, b) => a.position - b.position || a.id - b.id);

        return {
            dimension,
            years: this.years.map(year => ordered.filter(goal => goal.scale === Scale.Year && goal.period === PlanningCalendar.date(year))),
            destination: ordered.filter(goal => goal.scale === Scale.SevenYears),
        };
    }
}
