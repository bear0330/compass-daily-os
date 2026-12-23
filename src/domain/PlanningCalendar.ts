import { Scale, type Goal } from "../shared/PlanningContracts.ts";

export class PlanningCalendar {
    /** Collections of goals placed by horizon instead of by a calendar period. */
    private static readonly undatedSets: Partial<Record<Scale, string>> = {
        [Scale.Timeless]: "open",
        [Scale.Unscheduled]: "open",
        [Scale.SevenYears]: "horizon",
    };

    private static readonly undatedTitles: Partial<Record<Scale, string>> = {
        [Scale.Timeless]: "長期方向",
        [Scale.Unscheduled]: "尚未配置",
        [Scale.SevenYears]: "終點時要達成的目標",
    };

    static date(year: number, month = 1, day = 1) {
        return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
    }

    static addDays(date: string, days: number) {
        const value = new Date(date + "T00:00:00Z");
        value.setUTCDate(value.getUTCDate() + days);
        return value.toISOString().slice(0, 10);
    }

    static weekStart(date: string) {
        const day = new Date(date + "T00:00:00Z").getUTCDay();
        return this.addDays(date, -((day + 6) % 7));
    }

    static yearBounds(date: string): [string, string] {
        const year = Number(date.slice(0, 4));
        return [this.date(year), this.date(year, 12, 31)];
    }

    static quarterBounds(date: string): [string, string] {
        const year = Number(date.slice(0, 4));
        const firstMonth = Math.floor((Number(date.slice(5, 7)) - 1) / 3) * 3 + 1;

        return [this.date(year, firstMonth), this.addDays(this.date(year, firstMonth + 3), -1)];
    }

    static monthBounds(date: string): [string, string] {
        const year = Number(date.slice(0, 4));
        const month = Number(date.slice(5, 7));

        return [this.date(year, month), this.addDays(this.date(year, month + 1), -1)];
    }

    static weekBounds(date: string): [string, string] {
        const start = this.weekStart(date);
        return [start, this.addDays(start, 6)];
    }

    static isDated(scale: Scale) {
        return this.undatedSets[scale] === undefined;
    }

    static scaleBounds(scale: Scale, date: string): [string, string] | null {
        switch (scale) {
            case Scale.Year:
                return this.yearBounds(date);
            case Scale.Quarter:
                return this.quarterBounds(date);
            case Scale.Month:
                return this.monthBounds(date);
            case Scale.Week:
                return this.weekBounds(date);
            case Scale.Day:
                return [date, date];
            default:
                return null;
        }
    }

    static goalBounds(goal: Pick<Goal, "scale" | "period">) {
        return goal.period === null ? null : this.scaleBounds(goal.scale, goal.period);
    }

    static weekYear(date: string) {
        return Number(this.addDays(date, 3).slice(0, 4));
    }

    static firstWeek(year: number) {
        const jan4 = this.date(year, 1, 4);
        const day = new Date(jan4 + "T00:00:00Z").getUTCDay();
        return this.addDays(jan4, -((day + 6) % 7));
    }

    static setKey(goal: Pick<Goal, "scale" | "period">) {
        const { scale, period } = goal;
        const undatedSet = this.undatedSets[scale];
        if (undatedSet !== undefined) {
            if (period !== null) {
                throw new RangeError("Undated goals require an empty period");
            }
            return undatedSet;
        }

        if (!period) {
            throw new RangeError("A dated goal requires a period");
        }
        if (this.scaleBounds(scale, period)![0] !== period) {
            throw new RangeError("A period begins on its first day");
        }

        const year = period.slice(0, 4);
        switch (scale) {
            case Scale.Quarter:
                return "quarter:" + year;
            case Scale.Month:
                return "month:" + year;
            case Scale.Week:
                return "week:" + this.weekYear(period);
            case Scale.Day:
                return "day:" + period.slice(0, 7);
            default:
                return "year";
        }
    }

    static periods(scale: Scale, year: number, month: number) {
        const undatedTitle = this.undatedTitles[scale];
        if (undatedTitle !== undefined) {
            return [{ period: null, title: undatedTitle }];
        }

        if (scale === Scale.Year) {
            return Array.from({ length: 5 }, (_unused, index) => ({
                period: this.date(year + index),
                title: (year + index) + " 年",
            }));
        }
        if (scale === Scale.Quarter) {
            return Array.from({ length: 4 }, (_unused, index) => ({
                period: this.date(year, index * 3 + 1),
                title: "第 " + (index + 1) + " 季 · " + (index * 3 + 1) + "–" + (index * 3 + 3) + " 月",
            }));
        }
        if (scale === Scale.Month) {
            return Array.from({ length: 12 }, (_unused, index) => ({
                period: this.date(year, index + 1),
                title: (index + 1) + " 月",
            }));
        }
        if (scale === Scale.Week) {
            const periods = [];
            let date = this.firstWeek(year);
            let week = 1;
            while (date < this.firstWeek(year + 1)) {
                periods.push({ period: date, title: "W" + week + " · " + date.slice(5) });
                date = this.addDays(date, 7);
                week++;
            }
            return periods;
        }

        const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
        return Array.from({ length: days }, (_unused, index) => ({
            period: this.date(year, month, index + 1),
            title: (index + 1) + " 日",
        }));
    }
}
