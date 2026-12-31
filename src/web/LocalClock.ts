import { BusinessDate } from "../domain/BusinessDate.ts";

export class LocalClock {
    static display(instant: string | null) {
        if (!instant) {
            return "";
        }
        return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(instant)).replace(" ", "T");
    }

    static today() {
        return BusinessDate.today();
    }

    static currentMinute() {
        return this.minuteOf(this.display(new Date().toISOString()).slice(11));
    }

    /** Minutes since midnight for a time written as HH:MM. */
    static minuteOf(time: string) {
        const [hours, minutes] = time.split(":").map(Number);

        return hours * 60 + minutes;
    }

    static instant(value: string) {
        return value ? new Date(value + ":00+08:00").toISOString() : null;
    }
}
