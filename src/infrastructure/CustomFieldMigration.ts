export class CustomFieldMigration {
    static run(storage: DurableObjectStorage) {
        const sql = storage.sql;
        storage.transactionSync(() => {
            if (sql.exec("SELECT id FROM schema_migration WHERE version=5").toArray().length) {
                return;
            }

            const statements = [
                "CREATE TABLE custom_field_set (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, description TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0)",
                "CREATE TABLE custom_field (id INTEGER PRIMARY KEY AUTOINCREMENT, custom_field_set_id INTEGER NOT NULL REFERENCES custom_field_set(id), title TEXT NOT NULL, description TEXT NOT NULL, type INTEGER NOT NULL, options TEXT NOT NULL, position INTEGER NOT NULL, archived INTEGER NOT NULL DEFAULT 0)",
                "CREATE TABLE custom_field_assignment (id INTEGER PRIMARY KEY AUTOINCREMENT, custom_field_set_id INTEGER NOT NULL REFERENCES custom_field_set(id), space_id INTEGER REFERENCES space(id), objective_state_id INTEGER REFERENCES objective_state(id) ON DELETE CASCADE, plan_version_id INTEGER REFERENCES plan_version(id), planning_draft_id INTEGER REFERENCES planning_draft(id), set_key TEXT, definition TEXT NOT NULL, CHECK((space_id IS NOT NULL)+(objective_state_id IS NOT NULL)+(plan_version_id IS NOT NULL)+(planning_draft_id IS NOT NULL)=1))",
                "CREATE TABLE custom_field_value (id INTEGER PRIMARY KEY AUTOINCREMENT, custom_field_assignment_id INTEGER NOT NULL REFERENCES custom_field_assignment(id) ON DELETE CASCADE, custom_field_id INTEGER NOT NULL REFERENCES custom_field(id), value TEXT NOT NULL, UNIQUE(custom_field_assignment_id,custom_field_id))",
                "CREATE UNIQUE INDEX field_assignment_space ON custom_field_assignment(space_id,custom_field_set_id) WHERE space_id IS NOT NULL",
                "CREATE UNIQUE INDEX field_assignment_objective ON custom_field_assignment(objective_state_id,custom_field_set_id) WHERE objective_state_id IS NOT NULL",
                "CREATE UNIQUE INDEX field_assignment_version ON custom_field_assignment(plan_version_id,custom_field_set_id) WHERE plan_version_id IS NOT NULL",
                "CREATE UNIQUE INDEX field_assignment_draft ON custom_field_assignment(planning_draft_id,set_key,custom_field_set_id) WHERE planning_draft_id IS NOT NULL",
            ];
            for (const statement of statements) {
                sql.exec(statement);
            }

            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (5,?)", new Date().toISOString());
        });
    }
}
