export class AwarenessMigration {
    /** The six perfections and compassion: a starting list the owner can change. */
    private static readonly themes = ["布施", "持戒", "忍辱", "精進", "禪定", "智慧", "慈悲"];

    static run(storage: DurableObjectStorage) {
        const sql = storage.sql;
        storage.transactionSync(() => {
            if (sql.exec("SELECT id FROM schema_migration WHERE version=24").toArray().length) {
                return;
            }

            sql.exec("CREATE TABLE awareness_theme (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, position INTEGER NOT NULL, archived INTEGER NOT NULL DEFAULT 0)");
            sql.exec("CREATE TABLE awareness_note (id INTEGER PRIMARY KEY AUTOINCREMENT, business_date TEXT NOT NULL, minute_of_day INTEGER NOT NULL, awareness_theme_id INTEGER REFERENCES awareness_theme(id), positive TEXT NOT NULL, negative TEXT NOT NULL, todo TEXT NOT NULL, todo_done INTEGER NOT NULL, is_best INTEGER NOT NULL, is_improvement INTEGER NOT NULL, next_time TEXT NOT NULL, execution_record_id INTEGER REFERENCES execution_record(id) ON DELETE SET NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)");
            sql.exec("CREATE INDEX awareness_note_date ON awareness_note(business_date,minute_of_day)");

            for (const [position, name] of this.themes.entries()) {
                sql.exec("INSERT INTO awareness_theme(name,position) VALUES (?,?)", name, position);
            }

            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (24,?)", new Date().toISOString());
        });
    }
}
