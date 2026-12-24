import type { ReviewNote, ReviewPeriod, ReviewText } from "../shared/ReviewContracts.ts";

export class ReviewRepository {
    constructor(private readonly storage: DurableObjectStorage) {}

    private get sql() {
        return this.storage.sql;
    }

    private static readonly columns = "id,period,start_date AS 'from',end_date AS 'to',reflection,improvement,updated_at AS updatedAt";

    private table(spaceId: number | null) {
        return spaceId === null ? "personal_period_review" : "period_review";
    }

    private spaceCondition(spaceId: number | null) {
        return spaceId === null ? { condition: "", values: [] } : { condition: "space_id=? AND ", values: [spaceId] };
    }

    read(spaceId: number | null, period: ReviewPeriod, from: string) {
        const { condition, values } = this.spaceCondition(spaceId);
        return this.sql.exec<ReviewNote>("SELECT " + ReviewRepository.columns + " FROM " + this.table(spaceId) + " WHERE " + condition + "period=? AND start_date=?", ...values, period, from).toArray()[0] ?? null;
    }

    save(spaceId: number | null, period: ReviewPeriod, from: string, to: string, value: ReviewText) {
        const scoped = spaceId === null ? "" : "space_id,";
        const bindings = spaceId === null ? [] : [spaceId];
        this.sql.exec("INSERT INTO " + this.table(spaceId) + "(" + scoped + "period,start_date,end_date,reflection,improvement,updated_at) VALUES (" + (spaceId === null ? "" : "?,") + "?,?,?,?,?,?) ON CONFLICT(" + scoped + "period,start_date) DO UPDATE SET end_date=excluded.end_date,reflection=excluded.reflection,improvement=excluded.improvement,updated_at=excluded.updated_at", ...bindings, period, from, to, value.reflection, value.improvement, new Date().toISOString());

        return this.read(spaceId, period, from)!;
    }

    list(spaceId: number | null, from: string, to: string) {
        const { condition, values } = this.spaceCondition(spaceId);
        return this.sql.exec<ReviewNote>("SELECT " + ReviewRepository.columns + " FROM " + this.table(spaceId) + " WHERE " + condition + "start_date<=? AND end_date>=? ORDER BY start_date,period", ...values, to, from).toArray();
    }
}
