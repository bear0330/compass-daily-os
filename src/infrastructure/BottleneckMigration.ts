export class BottleneckMigration {
    static run(storage: DurableObjectStorage) {
        const sql = storage.sql;
        storage.transactionSync(() => {
            if (sql.exec("SELECT id FROM schema_migration WHERE version=25").toArray().length) {
                return;
            }

            sql.exec("CREATE TABLE bottleneck (id INTEGER PRIMARY KEY AUTOINCREMENT, space_id INTEGER NOT NULL REFERENCES space(id), scale INTEGER NOT NULL, start_date TEXT NOT NULL, content TEXT NOT NULL, evidence TEXT NOT NULL, next_action TEXT NOT NULL, change INTEGER, updated_at TEXT NOT NULL, UNIQUE(space_id,scale,start_date))");
            sql.exec("ALTER TABLE daily_focus ADD COLUMN on_bottleneck INTEGER");
            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (25,?)", new Date().toISOString());
        });
    }
}
