export class TimeBlockMigration {
    static run(storage: DurableObjectStorage) {
        storage.transactionSync(() => {
            const sql = storage.sql;
            if (sql.exec("SELECT id FROM schema_migration WHERE version=12").toArray().length) {
                return;
            }

            sql.exec("CREATE TABLE time_block (id INTEGER PRIMARY KEY AUTOINCREMENT, space_id INTEGER NOT NULL REFERENCES space(id), business_date TEXT NOT NULL, title TEXT NOT NULL, start_minute INTEGER NOT NULL, duration_minutes INTEGER NOT NULL, objective_id INTEGER REFERENCES objective(id) ON DELETE SET NULL, execution_id INTEGER REFERENCES execution_record(id) ON DELETE SET NULL)");
            sql.exec("CREATE INDEX time_block_space_date ON time_block(space_id,business_date,start_minute)");
            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (12,?)", new Date().toISOString());
        });
    }
}
