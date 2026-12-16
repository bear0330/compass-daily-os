export class PersonalAccessMigration {
    static run(storage: DurableObjectStorage) {
        const sql = storage.sql;
        storage.transactionSync(() => {
            if (sql.exec("SELECT id FROM schema_migration WHERE version=19").toArray().length) {
                return;
            }

            sql.exec("ALTER TABLE access_token ADD COLUMN grants TEXT");
            sql.exec("ALTER TABLE access_token ADD COLUMN personal_scopes TEXT NOT NULL DEFAULT '[]'");
            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (19,?)", new Date().toISOString());
        });
    }
}
