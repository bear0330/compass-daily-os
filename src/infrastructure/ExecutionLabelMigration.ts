export class ExecutionLabelMigration {
    static run(storage: DurableObjectStorage) {
        const sql = storage.sql;
        storage.transactionSync(() => {
            if (sql.exec("SELECT id FROM schema_migration WHERE version=22").toArray().length) {
                return;
            }

            sql.exec("CREATE TABLE execution_label (id INTEGER PRIMARY KEY AUTOINCREMENT, execution_record_id INTEGER NOT NULL REFERENCES execution_record(id) ON DELETE CASCADE, label_id INTEGER NOT NULL REFERENCES label(id), UNIQUE(execution_record_id,label_id))");
            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (22,?)", new Date().toISOString());
        });
    }
}
