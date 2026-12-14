export class AccessMigration {
    static run(storage: DurableObjectStorage) {
        const sql = storage.sql;
        storage.transactionSync(() => {
            if (sql.exec("SELECT id FROM schema_migration WHERE version=8").toArray().length) {
                return;
            }

            sql.exec("CREATE TABLE access_token (id INTEGER PRIMARY KEY AUTOINCREMENT, space_id INTEGER NOT NULL REFERENCES space(id), name TEXT NOT NULL, digest TEXT NOT NULL UNIQUE, scopes TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT)");
            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (8,?)", new Date().toISOString());
        });
    }
}
