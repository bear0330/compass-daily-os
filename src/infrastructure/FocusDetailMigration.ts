export class FocusDetailMigration {
    static run(storage: DurableObjectStorage) {
        const sql = storage.sql;
        storage.transactionSync(() => {
            if (sql.exec("SELECT id FROM schema_migration WHERE version=9").toArray().length) {
                return;
            }

            sql.exec("ALTER TABLE daily_focus ADD COLUMN minimum_outcome TEXT NOT NULL DEFAULT ''");
            sql.exec("ALTER TABLE daily_focus ADD COLUMN work_estimate_minutes INTEGER");
            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (9,?)", new Date().toISOString());
        });
    }
}
