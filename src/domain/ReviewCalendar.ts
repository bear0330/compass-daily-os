import { ReviewPeriod } from "../shared/ReviewContracts.ts";
import { PlanningCalendar } from "./PlanningCalendar.ts";

export class ReviewCalendar {
    static bounds(period: ReviewPeriod, date: string): [string, string] {
        switch (period) {
            case ReviewPeriod.Day:
                return [date, date];
            case ReviewPeriod.Week:
                return PlanningCalendar.weekBounds(date);
            case ReviewPeriod.Month:
                return PlanningCalendar.monthBounds(date);
            case ReviewPeriod.Quarter:
                return PlanningCalendar.quarterBounds(date);
            case ReviewPeriod.Year:
                return PlanningCalendar.yearBounds(date);
        }
    }
}
