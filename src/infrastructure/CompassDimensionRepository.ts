import { CompassLayout } from "../domain/CompassLayout.ts";
import type { Compass, CompassInput, CompassItem, InactiveCompassItem } from "../shared/Contracts.ts";

export class CompassDimensionRepository {
    constructor(private readonly storage: DurableObjectStorage) {}

    private get sql() {
        return this.storage.sql;
    }

    list(spaceId: number): Compass[] {
        return this.sql.exec<{ id: number; name: string }>("SELECT id,name FROM compass WHERE space_id=? ORDER BY id", spaceId).toArray().map(compass => ({
            ...compass,
            items: this.sql.exec<CompassItem>("SELECT i.id,i.dimension_id AS dimensionId,d.name AS label,i.position FROM compass_item i JOIN dimension d ON d.id=i.dimension_id WHERE i.compass_id=? AND i.position IS NOT NULL ORDER BY i.position", compass.id).toArray(),
            inactiveItems: this.sql.exec<InactiveCompassItem>("SELECT i.id,i.dimension_id AS dimensionId,d.name AS label FROM compass_item i JOIN dimension d ON d.id=i.dimension_id WHERE i.compass_id=? AND i.position IS NULL ORDER BY d.position,d.id", compass.id).toArray(),
        }));
    }

    seed(spaceId: number) {
        const id = this.sql.exec<{ id: number }>("INSERT INTO compass(name,space_id) VALUES (?,?) RETURNING id", "方向羅盤", spaceId).one().id;

        for (let position = 1; position <= CompassLayout.size; position++) {
            const dimensionId = this.sql.exec<{ id: number }>("INSERT INTO dimension(space_id,name,position) VALUES (?,?,?) RETURNING id", spaceId, CompassLayout.isCenter({ position }) ? "核心問題" : "面向 " + position, position).one().id;
            this.sql.exec("INSERT INTO compass_item(compass_id,dimension_id,position) VALUES (?,?,?)", id, dimensionId, position);
        }
    }

    update(spaceId: number, id: number, value: CompassInput) {
        return this.storage.transactionSync(() => {
            const current = this.list(spaceId).find(compass => compass.id === id);
            if (!current) {
                throw new RangeError("Compass not found");
            }

            const dimensions = new Set(this.sql.exec<{ id: number }>("SELECT id FROM dimension WHERE space_id=? AND archived=0", spaceId).toArray().map(dimension => dimension.id));
            if (value.items.some(item => !dimensions.has(item.dimensionId))) {
                throw new RangeError("Compass dimensions must be active in the same space");
            }

            this.sql.exec("UPDATE compass SET name=? WHERE id=?", value.name, id);
            this.sql.exec("UPDATE compass_item SET position=NULL WHERE compass_id=?", id);
            for (const item of value.items) {
                this.sql.exec("INSERT INTO compass_item(compass_id,dimension_id,position) VALUES (?,?,?) ON CONFLICT(compass_id,dimension_id) DO UPDATE SET position=excluded.position", id, item.dimensionId, item.position);
            }

            return this.list(spaceId).find(compass => compass.id === id)!;
        });
    }

    isSelected(spaceId: number, dimensionId: number) {
        return this.sql.exec("SELECT i.id FROM compass_item i JOIN compass c ON c.id=i.compass_id WHERE c.space_id=? AND i.dimension_id=? AND i.position IS NOT NULL", spaceId, dimensionId).toArray().length > 0;
    }
}
