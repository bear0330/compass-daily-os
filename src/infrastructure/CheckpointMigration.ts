export class CheckpointMigration {
    static run(storage: DurableObjectStorage) {
        storage.transactionSync(() => {
            const sql = storage.sql;
            if (sql.exec("SELECT id FROM schema_migration WHERE version=14").toArray().length) {
                return;
            }

            sql.exec("ALTER TABLE checkpoint ADD COLUMN reason TEXT NOT NULL DEFAULT ''");
            sql.exec("ALTER TABLE checkpoint ADD COLUMN replaces_checkpoint_id INTEGER REFERENCES checkpoint(id)");
            sql.exec("ALTER TABLE checkpoint ADD COLUMN assistant_token_id INTEGER REFERENCES access_token(id)");
            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (14,?)", new Date().toISOString());
        });
    }
}
