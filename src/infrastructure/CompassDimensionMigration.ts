export class CompassDimensionMigration {
    static run(storage: DurableObjectStorage) {
        storage.transactionSync(() => {
            const sql = storage.sql;
            if (sql.exec("SELECT id FROM schema_migration WHERE version=15").toArray().length) {
                return;
            }

            sql.exec("CREATE TABLE compass_item_new (id INTEGER PRIMARY KEY AUTOINCREMENT, compass_id INTEGER NOT NULL REFERENCES compass(id), dimension_id INTEGER NOT NULL REFERENCES dimension(id), position INTEGER CHECK(position BETWEEN 1 AND 9), UNIQUE(compass_id,dimension_id), UNIQUE(compass_id,position))");
            const items = sql.exec<{ id: number; compassId: number; spaceId: number; label: string; position: number }>("SELECT i.id,i.compass_id AS compassId,c.space_id AS spaceId,i.label,i.position FROM compass_item i JOIN compass c ON c.id=i.compass_id ORDER BY c.id,i.position").toArray();

            for (const item of items) {
                const name = item.label;
                const shortName = name.replace(/（[^）]*）$/, "");
                const existing = sql.exec<{ id: number }>("SELECT d.id FROM dimension d WHERE d.space_id=? AND d.archived=0 AND (d.name=? OR d.name=?) AND NOT EXISTS (SELECT 1 FROM compass_item_new i WHERE i.compass_id=? AND i.dimension_id=d.id) ORDER BY CASE WHEN d.name=? THEN 0 ELSE 1 END,d.id LIMIT 1", item.spaceId, name, shortName, item.compassId, name).toArray()[0];
                const dimensionId = existing?.id ?? sql.exec<{ id: number }>("INSERT INTO dimension(space_id,name,position) VALUES (?,?,(SELECT COALESCE(MAX(position),0)+1 FROM dimension WHERE space_id=?)) RETURNING id", item.spaceId, name, item.spaceId).one().id;

                sql.exec("UPDATE dimension SET name=? WHERE id=?", name, dimensionId);
                sql.exec("INSERT INTO compass_item_new(id,compass_id,dimension_id,position) VALUES (?,?,?,?)", item.id, item.compassId, dimensionId, item.position);
            }

            sql.exec("CREATE TABLE compass_entry_new (id INTEGER PRIMARY KEY AUTOINCREMENT, daily_entry_id INTEGER NOT NULL REFERENCES daily_entry(id), compass_item_id INTEGER NOT NULL REFERENCES compass_item_new(id), content TEXT NOT NULL, UNIQUE(daily_entry_id,compass_item_id))");
            sql.exec("CREATE TABLE compass_entry_objective_new (id INTEGER PRIMARY KEY AUTOINCREMENT, compass_entry_id INTEGER NOT NULL REFERENCES compass_entry_new(id), objective_id INTEGER NOT NULL REFERENCES objective(id), UNIQUE(compass_entry_id,objective_id))");
            sql.exec("CREATE TABLE compass_execution_new (id INTEGER PRIMARY KEY AUTOINCREMENT, compass_entry_id INTEGER NOT NULL REFERENCES compass_entry_new(id), execution_record_id INTEGER NOT NULL REFERENCES execution_record(id), UNIQUE(compass_entry_id,execution_record_id))");

            for (const table of ["compass_entry", "compass_entry_objective", "compass_execution"]) {
                sql.exec("INSERT INTO " + table + "_new SELECT * FROM " + table);
            }

            for (const table of ["compass_execution", "compass_entry_objective", "compass_entry", "compass_item"]) {
                sql.exec("DROP TABLE " + table);
            }

            for (const table of ["compass_item", "compass_entry", "compass_entry_objective", "compass_execution"]) {
                sql.exec("ALTER TABLE " + table + "_new RENAME TO " + table);
            }

            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (15,?)", new Date().toISOString());
        });
    }
}
