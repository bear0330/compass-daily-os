import type { ReviewNote, ReviewInput, ReviewPeriod } from "../shared/ReviewContracts.ts";

export class ReviewRepository {
    constructor(private readonly storage: DurableObjectStorage) {}

    private get sql() {
        return this.storage.sql;
    }

    read(spaceId: number, period: ReviewPeriod, from: string) {
        return this.sql.exec<ReviewNote>("SELECT id,period,start_date AS 'from',end_date AS 'to',reflection,improvement,updated_at AS updatedAt FROM period_review WHERE space_id=? AND period=? AND start_date=?", spaceId, period, from).toArray()[0] ?? null;
    }

    save(spaceId: number, input: ReviewInput, from: string, to: string) {
        this.sql.exec("INSERT INTO period_review(space_id,period,start_date,end_date,reflection,improvement,updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(space_id,period,start_date) DO UPDATE SET end_date=excluded.end_date,reflection=excluded.reflection,improvement=excluded.improvement,updated_at=excluded.updated_at", spaceId, input.period, from, to, input.reflection, input.improvement, new Date().toISOString());
        return this.read(spaceId, input.period, from)!;
    }

    list(spaceId: number, from: string, to: string) {
        return this.sql.exec<ReviewNote>("SELECT id,period,start_date AS 'from',end_date AS 'to',reflection,improvement,updated_at AS updatedAt FROM period_review WHERE space_id=? AND start_date<=? AND end_date>=? ORDER BY start_date,period", spaceId, to, from).toArray();
    }
}
