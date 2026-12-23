export class HorizonMigration {
    static run(storage: DurableObjectStorage) {
        const sql = storage.sql;
        storage.transactionSync(() => {
            if (sql.exec("SELECT id FROM schema_migration WHERE version=23").toArray().length) {
                return;
            }

            sql.exec("CREATE TABLE planning_horizon (id INTEGER PRIMARY KEY AUTOINCREMENT, space_id INTEGER NOT NULL UNIQUE REFERENCES space(id), end_date TEXT NOT NULL, year_vision TEXT NOT NULL, week_vision TEXT NOT NULL, updated_at TEXT NOT NULL)");
            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (23,?)", new Date().toISOString());
        });
    }
}
