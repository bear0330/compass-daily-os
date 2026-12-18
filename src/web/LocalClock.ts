export class LocalClock {
    static display(instant: string | null) {
        if (!instant) {
            return "";
        }
        return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(instant)).replace(" ", "T");
    }

    static today() {
        return this.display(new Date().toISOString()).slice(0, 10);
    }

    static instant(value: string) {
        return value ? new Date(value + ":00+08:00").toISOString() : null;
    }
}
