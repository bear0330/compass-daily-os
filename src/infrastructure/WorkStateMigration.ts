export class WorkStateMigration {
    static run(storage: DurableObjectStorage) {
        const sql = storage.sql;
        storage.transactionSync(() => {
            if (sql.exec("SELECT id FROM schema_migration WHERE version=10").toArray().length) {
                return;
            }

            sql.exec("CREATE TABLE objective_work_state (id INTEGER PRIMARY KEY AUTOINCREMENT, objective_id INTEGER NOT NULL REFERENCES objective(id), status INTEGER NOT NULL, note TEXT NOT NULL, created_at TEXT NOT NULL)");
            sql.exec("CREATE INDEX objective_work_state_latest ON objective_work_state(objective_id,id)");
            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (10,?)", new Date().toISOString());
        });
    }
}
