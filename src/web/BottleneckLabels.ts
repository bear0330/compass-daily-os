import { PlanningCalendar } from "../domain/PlanningCalendar.ts";
import type { BottleneckPeriod } from "../shared/BottleneckContracts.ts";
import { Scale } from "../shared/PlanningContracts.ts";

/** How bottlenecks are worded on screen. */
export class BottleneckLabels {
    static describeDate(date: string) {
        const [, month, day] = date.split("-").map(Number);
        return month + "/" + day;
    }

    static describeMark(onBottleneck: boolean | null) {
        if (onBottleneck === null) {
            return "未標記";
        }

        return onBottleneck ? "✓ 有處理" : "沒處理";
    }

    static describePeriod({ scale, period }: BottleneckPeriod) {
        if (scale === Scale.Month) {
            const [year, month] = period.split("-").map(Number);
            return year + " 年 " + month + " 月";
        }

        return PlanningCalendar.weekBounds(period).map(date => this.describeDate(date)).join("–") + " 當週";
    }
}
