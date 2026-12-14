import { Phase } from "../shared/Contracts.ts";

export class SpaceJournalMigration {
    static run(storage: DurableObjectStorage) {
        const sql = storage.sql;
        storage.transactionSync(() => {
            if (sql.exec("SELECT id FROM schema_migration WHERE version=3").toArray().length) {
                return;
            }

            const spaces = sql.exec<{ id: number }>("SELECT id FROM space ORDER BY id LIMIT 2").toArray();
            const personal = spaces[0].id;
            const business = spaces[1].id;
            const compasses = sql.exec<{ id: number }>("SELECT id FROM compass ORDER BY id").toArray();
            sql.exec("ALTER TABLE compass ADD COLUMN space_id INTEGER REFERENCES space(id)");
            sql.exec("UPDATE compass SET space_id=?", personal);
            sql.exec("UPDATE compass SET space_id=? WHERE id=?", business, compasses[1].id);

            const statements = [
                "CREATE TABLE daily_entry_new (id INTEGER PRIMARY KEY AUTOINCREMENT, space_id INTEGER NOT NULL REFERENCES space(id), date TEXT NOT NULL, journal TEXT NOT NULL, goal TEXT NOT NULL, weather TEXT NOT NULL, mood TEXT NOT NULL, water INTEGER NOT NULL, exercise INTEGER NOT NULL, UNIQUE(space_id,date))",
                "CREATE TABLE compass_entry_new (id INTEGER PRIMARY KEY AUTOINCREMENT, daily_entry_id INTEGER NOT NULL REFERENCES daily_entry_new(id), compass_item_id INTEGER NOT NULL REFERENCES compass_item(id), content TEXT NOT NULL, UNIQUE(daily_entry_id,compass_item_id))",
                "CREATE TABLE success_entry_new (id INTEGER PRIMARY KEY AUTOINCREMENT, daily_entry_id INTEGER NOT NULL UNIQUE REFERENCES daily_entry_new(id), content TEXT NOT NULL, points INTEGER)",
                "CREATE TABLE pdca_entry_new (id INTEGER PRIMARY KEY AUTOINCREMENT, daily_entry_id INTEGER NOT NULL REFERENCES daily_entry_new(id), phase INTEGER NOT NULL, content TEXT NOT NULL, UNIQUE(daily_entry_id,phase))",
            ];
            for (const statement of statements) {
                sql.exec(statement);
            }

            sql.exec("INSERT INTO daily_entry_new(id,space_id,date,journal,goal,weather,mood,water,exercise) SELECT id,?,date,journal,goal,weather,mood,water,exercise FROM daily_entry", personal);
            sql.exec("INSERT INTO daily_entry_new(space_id,date,journal,goal,weather,mood,water,exercise) SELECT DISTINCT ?,d.date,'','','','',0,0 FROM daily_entry d JOIN compass_entry ce ON ce.daily_entry_id=d.id JOIN compass_item ci ON ci.id=ce.compass_item_id JOIN compass c ON c.id=ci.compass_id WHERE c.space_id=?", business, business);
            sql.exec("INSERT INTO compass_entry_new(id,daily_entry_id,compass_item_id,content) SELECT ce.id,n.id,ce.compass_item_id,ce.content FROM compass_entry ce JOIN daily_entry d ON d.id=ce.daily_entry_id JOIN compass_item ci ON ci.id=ce.compass_item_id JOIN compass c ON c.id=ci.compass_id JOIN daily_entry_new n ON n.date=d.date AND n.space_id=c.space_id");
            sql.exec("INSERT INTO success_entry_new(id,daily_entry_id,content,points) SELECT id,daily_entry_id,content,points FROM success_entry");
            sql.exec("INSERT INTO pdca_entry_new(id,daily_entry_id,phase,content) SELECT id,daily_entry_id,phase,content FROM pdca_entry");

            for (const phase of [Phase.Plan, Phase.Do, Phase.Check, Phase.Act]) {
                sql.exec("INSERT INTO pdca_entry_new(daily_entry_id,phase,content) SELECT id,?,'' FROM daily_entry_new WHERE space_id=?", phase, business);
            }
            for (const table of ["compass_entry", "success_entry", "pdca_entry", "daily_entry"]) {
                sql.exec("DROP TABLE " + table);
            }
            for (const table of ["daily_entry", "compass_entry", "success_entry", "pdca_entry"]) {
                sql.exec("ALTER TABLE " + table + "_new RENAME TO " + table);
            }

            for (const space of sql.exec<{ id: number }>("SELECT id FROM space WHERE id NOT IN (SELECT space_id FROM compass)").toArray()) {
                SpaceJournalMigration.seedCompass(storage, space.id);
            }
            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (?,?)", 3, new Date().toISOString());
        });
    }

    static seedCompass(storage: DurableObjectStorage, spaceId: number) {
        const sql = storage.sql;
        const id = sql.exec<{ id: number }>("INSERT INTO compass(name,space_id) VALUES (?,?) RETURNING id", "方向羅盤", spaceId).one().id;
        for (let position = 1; position <= 9; position++) {
            sql.exec("INSERT INTO compass_item(compass_id,label,position) VALUES (?,?,?)", id, position === 5 ? "核心問題" : "面向 " + position, position);
        }
    }
}
