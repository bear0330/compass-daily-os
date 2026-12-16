import { PersonalDailyMerge } from "../domain/PersonalDailyMerge.ts";
import type { PersonalDailySource } from "../shared/PersonalDailyContracts.ts";
import { PersonalDailyRepository } from "./PersonalDailyRepository.ts";
import { SQLiteWorkspaceRepository } from "./WorkspaceRepository.ts";

export class PersonalDailyMigration {
    static run(storage: DurableObjectStorage) {
        storage.transactionSync(() => {
            const sql = storage.sql;
            if (sql.exec("SELECT id FROM schema_migration WHERE version=17").toArray().length) {
                return;
            }

            sql.exec("CREATE TABLE personal_daily (id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL UNIQUE, revision INTEGER NOT NULL CHECK(revision>0), content TEXT NOT NULL, conflicts TEXT NOT NULL)");
            sql.exec("CREATE TABLE personal_daily_source (id INTEGER PRIMARY KEY AUTOINCREMENT, personal_daily_id INTEGER NOT NULL REFERENCES personal_daily(id), source_entry_id INTEGER NOT NULL UNIQUE REFERENCES daily_entry(id), space_id INTEGER NOT NULL REFERENCES space(id), space_name TEXT NOT NULL, content TEXT NOT NULL)");
            sql.exec("CREATE INDEX personal_daily_source_day ON personal_daily_source(personal_daily_id)");

            const legacy = new SQLiteWorkspaceRepository(storage);
            const repository = new PersonalDailyRepository(storage);
            const dates = new Map<string, PersonalDailySource[]>();
            const rows = sql.exec<{ id: number; date: string; spaceId: number; spaceName: string }>("SELECT d.id,d.date,d.space_id AS spaceId,s.name AS spaceName FROM daily_entry d JOIN space s ON s.id=d.space_id ORDER BY d.date,d.space_id").toArray();

            for (const { id, date, spaceId, spaceName } of rows) {
                const entry = legacy.readDaily(spaceId, date);
                if (!entry || entry.id !== id) {
                    throw new Error("Legacy daily entry is missing");
                }

                const sources = dates.get(date) ?? [];
                sources.push({ entryId: id, spaceId, spaceName, value: PersonalDailyMerge.normalize(entry) });
                dates.set(date, sources);
            }

            for (const [date, sources] of dates) {
                repository.importLegacy(date, sources);
            }

            sql.exec("INSERT INTO schema_migration(version,applied_at) VALUES (17,?)", new Date().toISOString());
        });
    }
}
