import type { HorizonRepository } from "../application/PlanningService.ts";
import type { Horizon, HorizonInput } from "../shared/HorizonContracts.ts";

export class SQLiteHorizonRepository implements HorizonRepository {
    private static readonly columns = "end_date AS endDate,year_vision AS yearVision,week_vision AS weekVision,updated_at AS updatedAt";

    constructor(private readonly storage: DurableObjectStorage) {}

    read(spaceId: number) {
        return this.storage.sql.exec<Horizon>("SELECT " + SQLiteHorizonRepository.columns + " FROM planning_horizon WHERE space_id=?", spaceId).toArray()[0] ?? null;
    }

    save(spaceId: number, input: HorizonInput) {
        return this.storage.sql.exec<Horizon>("INSERT INTO planning_horizon(space_id,end_date,year_vision,week_vision,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(space_id) DO UPDATE SET end_date=excluded.end_date,year_vision=excluded.year_vision,week_vision=excluded.week_vision,updated_at=excluded.updated_at RETURNING " + SQLiteHorizonRepository.columns,
            spaceId, input.endDate, input.yearVision, input.weekVision, new Date().toISOString()).one();
    }
}
