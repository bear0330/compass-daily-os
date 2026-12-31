/** The Taipei calendar date that every record belongs to. */
export class BusinessDate {
    static today(now = new Date()) {
        return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
    }
}
