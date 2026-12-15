export class ChecklistMigration {
    static run(storage: DurableObjectStorage) {
        const sql = storage.sql;
        storage.transactionSync(() => {
            if (sql.exec("SELECT id FROM schema_migration WHERE version=11").toArray().length) {
                return;
            }

            sql.exec("ALTER TABLE execution_record ADD COLUMN checklist INTEGER NOT NULL DEFAULT 0");
            sql.exec("ALTER TABLE execution_record ADD COLUMN daily_objective_id INTEGER REFERENCES objective(id)");
            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (11,?)", new Date().toISOString());
        });
    }
}
