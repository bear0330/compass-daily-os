export class ExecutionMigration {
    static run(storage: DurableObjectStorage) {
        const sql = storage.sql;
        storage.transactionSync(() => {
            if (sql.exec("SELECT id FROM schema_migration WHERE version=4").toArray().length) {
                return;
            }

            const statements = [
                "ALTER TABLE execution_record ADD COLUMN title TEXT NOT NULL DEFAULT ''",
                "ALTER TABLE execution_record ADD COLUMN completion INTEGER",
                "ALTER TABLE execution_record ADD COLUMN updated_at TEXT",
                "CREATE TABLE metric (id INTEGER PRIMARY KEY AUTOINCREMENT, space_id INTEGER NOT NULL REFERENCES space(id), name TEXT NOT NULL, unit TEXT NOT NULL)",
                "CREATE TABLE metric_log (id INTEGER PRIMARY KEY AUTOINCREMENT, execution_record_id INTEGER NOT NULL REFERENCES execution_record(id), metric_id INTEGER NOT NULL REFERENCES metric(id), value REAL NOT NULL)",
                "CREATE TABLE compass_entry_objective (id INTEGER PRIMARY KEY AUTOINCREMENT, compass_entry_id INTEGER NOT NULL REFERENCES compass_entry(id), objective_id INTEGER NOT NULL REFERENCES objective(id), UNIQUE(compass_entry_id,objective_id))",
                "CREATE TABLE compass_execution (id INTEGER PRIMARY KEY AUTOINCREMENT, compass_entry_id INTEGER NOT NULL REFERENCES compass_entry(id), execution_record_id INTEGER NOT NULL REFERENCES execution_record(id), UNIQUE(compass_entry_id,execution_record_id))",
                "CREATE INDEX execution_record_space_date ON execution_record(space_id,business_date)",
                "CREATE INDEX execution_objective_objective ON execution_objective(objective_id)",
                "CREATE INDEX metric_log_metric ON metric_log(metric_id)",
                "CREATE TABLE resume_point (id INTEGER PRIMARY KEY AUTOINCREMENT, objective_id INTEGER NOT NULL REFERENCES objective(id), content TEXT NOT NULL, blocker TEXT NOT NULL, next_action TEXT NOT NULL, reference TEXT NOT NULL, reason TEXT NOT NULL, resume_at TEXT, created_at TEXT NOT NULL, resumed_at TEXT)",
            ];
            for (const statement of statements) {
                sql.exec(statement);
            }
            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (4,?)", new Date().toISOString());
        });
    }
}
