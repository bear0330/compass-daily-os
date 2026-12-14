import { compassSeeds } from "./Seed.ts";

export class Migration {
    static run(storage: DurableObjectStorage) {
        const sql = storage.sql;
        storage.transactionSync(() => {
            sql.exec("CREATE TABLE IF NOT EXISTS schema_migration (id INTEGER PRIMARY KEY AUTOINCREMENT, version INTEGER NOT NULL UNIQUE, applied_at TEXT NOT NULL)");
            if (sql.exec("SELECT id FROM schema_migration WHERE version = 1").toArray().length) {
                return;
            }

            const statements = [
                "CREATE TABLE compass (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL)",
                "CREATE TABLE compass_item (id INTEGER PRIMARY KEY AUTOINCREMENT, compass_id INTEGER NOT NULL REFERENCES compass(id), label TEXT NOT NULL, position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 18), UNIQUE(compass_id, position))",
                "CREATE TABLE daily_entry (id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL UNIQUE, journal TEXT NOT NULL, goal TEXT NOT NULL, weather TEXT NOT NULL, mood TEXT NOT NULL, water INTEGER NOT NULL, exercise INTEGER NOT NULL)",
                "CREATE TABLE compass_entry (id INTEGER PRIMARY KEY AUTOINCREMENT, daily_entry_id INTEGER NOT NULL REFERENCES daily_entry(id), compass_item_id INTEGER NOT NULL REFERENCES compass_item(id), content TEXT NOT NULL, UNIQUE(daily_entry_id, compass_item_id))",
                "CREATE TABLE success_entry (id INTEGER PRIMARY KEY AUTOINCREMENT, daily_entry_id INTEGER NOT NULL UNIQUE REFERENCES daily_entry(id), content TEXT NOT NULL, points INTEGER)",
                "CREATE TABLE pdca_entry (id INTEGER PRIMARY KEY AUTOINCREMENT, daily_entry_id INTEGER NOT NULL REFERENCES daily_entry(id), phase INTEGER NOT NULL, content TEXT NOT NULL, UNIQUE(daily_entry_id, phase))",
                "CREATE TABLE objective (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, description TEXT NOT NULL, parent_id INTEGER REFERENCES objective(id))",
                "CREATE TABLE user (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, email_verified INTEGER NOT NULL, image TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
                "CREATE TABLE session (id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT NOT NULL UNIQUE, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, ip_address TEXT, user_agent TEXT, user_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE)",
                "CREATE TABLE account (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT NOT NULL, provider_id TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE, access_token TEXT, refresh_token TEXT, id_token TEXT, access_token_expires_at INTEGER, refresh_token_expires_at INTEGER, scope TEXT, password TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
                "CREATE TABLE verification (id INTEGER PRIMARY KEY AUTOINCREMENT, identifier TEXT NOT NULL, value TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
                "CREATE TABLE rate_limit (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE, count INTEGER NOT NULL, last_request INTEGER NOT NULL)",
                "CREATE INDEX session_user_id ON session(user_id)",
                "CREATE INDEX account_user_id ON account(user_id)",
                "CREATE INDEX verification_identifier ON verification(identifier)",
            ];
            for (const statement of statements) {
                sql.exec(statement);
            }

            for (const seed of compassSeeds) {
                const compass = sql.exec<{ id: number }>("INSERT INTO compass(name) VALUES (?) RETURNING id", seed.name).one();
                for (const [index, label] of seed.labels.entries()) {
                    sql.exec("INSERT INTO compass_item(compass_id,label,position) VALUES (?,?,?)", compass.id, label, index + 1);
                }
            }
            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (?,?)", 1, new Date().toISOString());
        });
    }
}
