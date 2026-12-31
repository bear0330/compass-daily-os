import type { Bottleneck, BottleneckContent, BottleneckPeriod } from "../shared/BottleneckContracts.ts";

export class BottleneckRepository {
    private static readonly columns = "id,scale,start_date AS period,content,evidence,next_action AS nextAction,change,updated_at AS updatedAt";

    constructor(private readonly storage: DurableObjectStorage) {}

    list(spaceId: number) {
        return this.storage.sql.exec<Bottleneck>("SELECT " + BottleneckRepository.columns + " FROM bottleneck WHERE space_id=? ORDER BY start_date,scale", spaceId).toArray();
    }

    save(spaceId: number, { scale, period }: BottleneckPeriod, value: BottleneckContent) {
        return this.storage.sql.exec<Bottleneck>("INSERT INTO bottleneck(space_id,scale,start_date,content,evidence,next_action,change,updated_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(space_id,scale,start_date) DO UPDATE SET content=excluded.content,evidence=excluded.evidence,next_action=excluded.next_action,change=excluded.change,updated_at=excluded.updated_at RETURNING " + BottleneckRepository.columns,
            spaceId, scale, period, value.content, value.evidence, value.nextAction, value.change, new Date().toISOString()).one();
    }
}
