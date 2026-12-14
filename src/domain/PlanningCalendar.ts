import { Scale, type Goal } from "../shared/PlanningContracts.ts";

export class PlanningCalendar {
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

    static goalBounds(goal: Pick<Goal, "scale" | "period">): [string, string] | null {
        const { scale, period } = goal;
        if (period === null) {
            return null;
        }

        const year = Number(period.slice(0, 4));
        const month = Number(period.slice(5, 7));
        switch (scale) {
            case Scale.Year:
                return [period, this.date(year, 12, 31)];
            case Scale.Month:
                return [period, this.addDays(this.date(year, month + 1), -1)];
            case Scale.Week:
                return [period, this.addDays(period, 6)];
            case Scale.Day:
                return [period, period];
            default:
                return null;
        }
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
        if (scale === Scale.Timeless || scale === Scale.Unscheduled) {
            if (period !== null) {
                throw new RangeError("Unscheduled goals require an empty period");
            }
            return "open";
        }
        if (!period) {
            throw new RangeError("A scheduled goal requires a date");
        }

        const year = period.slice(0, 4);
        const month = period.slice(0, 7);
        switch (scale) {
            case Scale.Year:
                if (!period.endsWith("-01-01")) {
                    throw new RangeError("Invalid year period");
                }
                return "year";
            case Scale.Month:
                if (!period.endsWith("-01")) {
                    throw new RangeError("Invalid month period");
                }
                return "month:" + year;
            case Scale.Week:
                if (new Date(period + "T00:00:00Z").getUTCDay() !== 1) {
                    throw new RangeError("Weeks begin on Monday");
                }
                return "week:" + this.weekYear(period);
            case Scale.Day:
                return "day:" + month;
        }
    }

    static periods(scale: Scale, year: number, month: number) {
        if (scale === Scale.Timeless || scale === Scale.Unscheduled) {
            return [{ period: null, title: scale === Scale.Timeless ? "長期方向" : "尚未配置" }];
        }
        if (scale === Scale.Year) {
            return Array.from({ length: 5 }, (_unused, index) => ({
                period: this.date(year + index),
                title: (year + index) + " 年",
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
