export class ActionContinuationMigration {
    static run(storage: DurableObjectStorage) {
        storage.transactionSync(() => {
            const sql = storage.sql;
            if (sql.exec("SELECT id FROM schema_migration WHERE version=13").toArray().length) {
                return;
            }

            sql.exec("CREATE TABLE execution_work_state (id INTEGER PRIMARY KEY AUTOINCREMENT, execution_record_id INTEGER NOT NULL REFERENCES execution_record(id) ON DELETE CASCADE, status INTEGER NOT NULL, note TEXT NOT NULL, next_action TEXT NOT NULL, reference TEXT NOT NULL, created_at TEXT NOT NULL)");
            sql.exec("CREATE INDEX execution_work_state_latest ON execution_work_state(execution_record_id,id)");
            sql.exec("CREATE TABLE action_continuation (id INTEGER PRIMARY KEY AUTOINCREMENT, space_id INTEGER NOT NULL REFERENCES space(id), source_date TEXT NOT NULL, target_date TEXT NOT NULL, source_kind INTEGER NOT NULL, source_id INTEGER NOT NULL, execution_record_id INTEGER NOT NULL REFERENCES execution_record(id) ON DELETE CASCADE, UNIQUE(space_id,target_date,source_date,source_kind,source_id))");
            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (13,?)", new Date().toISOString());
        });
    }
}
