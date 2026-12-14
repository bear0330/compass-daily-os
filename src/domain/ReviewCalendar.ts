import { ReviewPeriod } from "../shared/ReviewContracts.ts";
import { PlanningCalendar } from "./PlanningCalendar.ts";

export class ReviewCalendar {
    static bounds(period: ReviewPeriod, date: string): [string, string] {
        const year = Number(date.slice(0, 4));
        const month = Number(date.slice(5, 7));
        switch (period) {
            case ReviewPeriod.Day:
                return [date, date];
            case ReviewPeriod.Week: {
                const start = PlanningCalendar.weekStart(date);
                return [start, PlanningCalendar.addDays(start, 6)];
            }
            case ReviewPeriod.Month:
                return [PlanningCalendar.date(year, month), PlanningCalendar.addDays(PlanningCalendar.date(year, month + 1), -1)];
            case ReviewPeriod.Quarter: {
                const firstMonth = Math.floor((month - 1) / 3) * 3 + 1;
                return [PlanningCalendar.date(year, firstMonth), PlanningCalendar.addDays(PlanningCalendar.date(year, firstMonth + 3), -1)];
            }
            case ReviewPeriod.Year:
                return [PlanningCalendar.date(year), PlanningCalendar.date(year, 12, 31)];
        }
    }
}
