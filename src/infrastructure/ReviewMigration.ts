export class ReviewMigration {
    static run(storage: DurableObjectStorage) {
        const sql = storage.sql;
        storage.transactionSync(() => {
            if (sql.exec("SELECT id FROM schema_migration WHERE version=6").toArray().length) {
                return;
            }

            sql.exec("CREATE TABLE period_review (id INTEGER PRIMARY KEY AUTOINCREMENT, space_id INTEGER NOT NULL REFERENCES space(id), period INTEGER NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL, reflection TEXT NOT NULL, improvement TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(space_id,period,start_date))");
            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (6,?)", new Date().toISOString());
        });
    }
}
