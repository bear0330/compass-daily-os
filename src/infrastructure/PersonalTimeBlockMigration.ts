export class PersonalTimeBlockMigration {
    static run(storage: DurableObjectStorage) {
        storage.transactionSync(() => {
            const sql = storage.sql;
            if (sql.exec("SELECT id FROM schema_migration WHERE version=18").toArray().length) {
                return;
            }

            const previousSequence = sql.exec<{ seq: number }>("SELECT seq FROM sqlite_sequence WHERE name='time_block'").toArray()[0]?.seq ?? 0;

            sql.exec("CREATE TABLE time_block_new (id INTEGER PRIMARY KEY AUTOINCREMENT, space_id INTEGER REFERENCES space(id), business_date TEXT NOT NULL, title TEXT NOT NULL, start_minute INTEGER NOT NULL, duration_minutes INTEGER NOT NULL, objective_id INTEGER REFERENCES objective(id) ON DELETE SET NULL, execution_id INTEGER REFERENCES execution_record(id) ON DELETE SET NULL, CHECK(space_id IS NOT NULL OR (objective_id IS NULL AND execution_id IS NULL)))");
            sql.exec("INSERT INTO time_block_new(id,space_id,business_date,title,start_minute,duration_minutes,objective_id,execution_id) SELECT id,space_id,business_date,title,start_minute,duration_minutes,objective_id,execution_id FROM time_block");
            sql.exec("DROP TABLE time_block");
            sql.exec("ALTER TABLE time_block_new RENAME TO time_block");

            const sequence = sql.exec<{ seq: number }>("SELECT seq FROM sqlite_sequence WHERE name='time_block'").toArray()[0];
            if (sequence) {
                sql.exec("UPDATE sqlite_sequence SET seq=MAX(seq,?) WHERE name='time_block'", previousSequence);
            } else if (previousSequence > 0) {
                sql.exec("INSERT INTO sqlite_sequence(name,seq) VALUES ('time_block',?)", previousSequence);
            }

            sql.exec("CREATE INDEX time_block_space_date ON time_block(space_id,business_date,start_minute)");
            sql.exec("CREATE INDEX time_block_date ON time_block(business_date,start_minute)");

            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (18,?)", new Date().toISOString());
        });
    }
}
