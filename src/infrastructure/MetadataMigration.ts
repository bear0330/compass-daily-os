export class MetadataMigration {
    static run(storage: DurableObjectStorage) {
        const sql = storage.sql;
        storage.transactionSync(() => {
            if (sql.exec("SELECT id FROM schema_migration WHERE version=7").toArray().length) {
                return;
            }

            for (const table of ["dimension", "label"]) {
                sql.exec("ALTER TABLE " + table + " ADD COLUMN archived INTEGER NOT NULL DEFAULT 0");
                sql.exec("ALTER TABLE " + table + " ADD COLUMN position INTEGER NOT NULL DEFAULT 0");
                sql.exec("UPDATE " + table + " SET position=id");
            }

            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (7,?)", new Date().toISOString());
        });
    }
}
