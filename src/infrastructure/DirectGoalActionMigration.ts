export class DirectGoalActionMigration {
    static run(storage: DurableObjectStorage) {
        const sql = storage.sql;
        storage.transactionSync(() => {
            if (sql.exec("SELECT id FROM schema_migration WHERE version=21").toArray().length) {
                return;
            }

            sql.exec("ALTER TABLE execution_record ADD COLUMN direct_objective_id INTEGER REFERENCES objective(id)");
            sql.exec("CREATE UNIQUE INDEX execution_record_direct_goal_day ON execution_record(space_id,business_date,direct_objective_id) WHERE direct_objective_id IS NOT NULL");
            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (21,?)", new Date().toISOString());
        });
    }
}
