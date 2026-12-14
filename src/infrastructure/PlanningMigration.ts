export class PlanningMigration {
    static run(storage: DurableObjectStorage) {
        const sql = storage.sql;
        storage.transactionSync(() => {
            if (sql.exec("SELECT id FROM schema_migration WHERE version=2").toArray().length) {
                return;
            }

            const statements = [
                "CREATE TABLE space (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, source_dimension_id INTEGER REFERENCES dimension(id))",
                "CREATE TABLE dimension (id INTEGER PRIMARY KEY AUTOINCREMENT, space_id INTEGER NOT NULL REFERENCES space(id), name TEXT NOT NULL)",
                "CREATE TABLE label (id INTEGER PRIMARY KEY AUTOINCREMENT, space_id INTEGER NOT NULL REFERENCES space(id), name TEXT NOT NULL, color TEXT NOT NULL)",
                "ALTER TABLE objective ADD COLUMN space_id INTEGER REFERENCES space(id)",
                "CREATE TABLE planning_set (id INTEGER PRIMARY KEY AUTOINCREMENT, space_id INTEGER NOT NULL REFERENCES space(id), set_key TEXT NOT NULL, UNIQUE(space_id,set_key))",
                "CREATE TABLE plan_version (id INTEGER PRIMARY KEY AUTOINCREMENT, planning_set_id INTEGER NOT NULL REFERENCES planning_set(id), version INTEGER NOT NULL, created_at TEXT NOT NULL, UNIQUE(planning_set_id,version))",
                "CREATE TABLE planning_draft (id INTEGER PRIMARY KEY AUTOINCREMENT, space_id INTEGER NOT NULL UNIQUE REFERENCES space(id), revision INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 0)",
                "CREATE TABLE objective_state (id INTEGER PRIMARY KEY AUTOINCREMENT, objective_id INTEGER NOT NULL REFERENCES objective(id), plan_version_id INTEGER REFERENCES plan_version(id), planning_draft_id INTEGER REFERENCES planning_draft(id), payload TEXT NOT NULL, CHECK((plan_version_id IS NULL) <> (planning_draft_id IS NULL)), UNIQUE(plan_version_id,objective_id), UNIQUE(planning_draft_id,objective_id))",
                "CREATE TABLE daily_focus (id INTEGER PRIMARY KEY AUTOINCREMENT, space_id INTEGER NOT NULL REFERENCES space(id), business_date TEXT NOT NULL, objective_id INTEGER NOT NULL REFERENCES objective(id), objective_state_id INTEGER NOT NULL REFERENCES objective_state(id), outcome TEXT NOT NULL, budget_minutes INTEGER, next_action TEXT NOT NULL, reason TEXT NOT NULL, active INTEGER NOT NULL, created_at TEXT NOT NULL)",
                "CREATE UNIQUE INDEX daily_focus_active ON daily_focus(space_id,business_date) WHERE active=1",
                "CREATE TABLE checkpoint (id INTEGER PRIMARY KEY AUTOINCREMENT, daily_focus_id INTEGER NOT NULL REFERENCES daily_focus(id), due_at TEXT NOT NULL, status INTEGER NOT NULL, created_at TEXT NOT NULL)",
                "CREATE TABLE execution_record (id INTEGER PRIMARY KEY AUTOINCREMENT, space_id INTEGER NOT NULL REFERENCES space(id), business_date TEXT NOT NULL, content TEXT NOT NULL, human_effort_minutes INTEGER, created_at TEXT NOT NULL)",
                "CREATE TABLE execution_objective (id INTEGER PRIMARY KEY AUTOINCREMENT, execution_record_id INTEGER NOT NULL REFERENCES execution_record(id), objective_id INTEGER NOT NULL REFERENCES objective(id), UNIQUE(execution_record_id,objective_id))",
                "CREATE TABLE check_in (id INTEGER PRIMARY KEY AUTOINCREMENT, daily_focus_id INTEGER NOT NULL REFERENCES daily_focus(id), execution_record_id INTEGER NOT NULL UNIQUE REFERENCES execution_record(id), checkpoint_id INTEGER REFERENCES checkpoint(id), blocker TEXT NOT NULL, next_action TEXT NOT NULL, forecast INTEGER NOT NULL, next_checkpoint_at TEXT)",
            ];
            for (const statement of statements) {
                sql.exec(statement);
            }

            const personal = sql.exec<{ id: number }>("INSERT INTO space(name) VALUES (?) RETURNING id", "個人").one().id;
            const names = ["身體與健康", "企業與成為企業家", "個性發展與學習", "愛情與家庭", "經濟條件與物質生活", "愉悅感與情緒", "朋友與交際圈"];
            let sourceDimensionId: number | null = null;
            for (const name of names) {
                const id = sql.exec<{ id: number }>("INSERT INTO dimension(space_id,name) VALUES (?,?) RETURNING id", personal, name).one().id;
                if (name === names[1]) {
                    sourceDimensionId = id;
                }
            }
            const business = sql.exec<{ id: number }>("INSERT INTO space(name,source_dimension_id) VALUES (?,?) RETURNING id", "企業", sourceDimensionId).one().id;
            for (const label of [{ name: "Strategy", color: "#657bb4" }, { name: "Tactics", color: "#9470b1" }, { name: "Operational", color: "#47876a" }]) {
                sql.exec("INSERT INTO label(space_id,name,color) VALUES (?,?,?)", business, label.name, label.color);
            }
            sql.exec("UPDATE objective SET space_id=? WHERE space_id IS NULL", personal);
            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (?,?)", 2, new Date().toISOString());
        });
    }
}
