import { SQLiteWorkspaceRepository } from "./WorkspaceRepository.ts";
import { PersonalDailyConflict } from "../domain/PersonalDailyConflict.ts";
import { PersonalDailyMerge } from "../domain/PersonalDailyMerge.ts";
import { personalDailyStateSchema, type PersonalDailySource, type PersonalDailyState, type PersonalDailyUpdate } from "../shared/PersonalDailyContracts.ts";

type DailyRow = { id: number; revision: number; content: string; conflicts: string };
type SourceRow = { entryId: number; spaceId: number; spaceName: string; content: string };

export class PersonalDailyRepository {
    /** Every table that makes a date count as a day with records. */
    private static readonly activitySources = [
        { table: "personal_daily", column: "date" },
        { table: "daily_entry", column: "date" },
        { table: "time_block", column: "business_date" },
        { table: "daily_focus", column: "business_date" },
        { table: "execution_record", column: "business_date" },
        { table: "awareness_note", column: "business_date" },
    ];

    private readonly spaces: SQLiteWorkspaceRepository;

    constructor(private readonly storage: DurableObjectStorage) {
        this.spaces = new SQLiteWorkspaceRepository(storage);
    }

    private get sql() {
        return this.storage.sql;
    }

    read(date: string): PersonalDailyState {
        const row = this.sql.exec<DailyRow>("SELECT id,revision,content,conflicts FROM personal_daily WHERE date=?", date).toArray()[0];
        if (!row) {
            return { date, revision: 0, value: PersonalDailyMerge.empty(date), conflictFields: [], sources: [] };
        }

        const sources = this.sql.exec<SourceRow>("SELECT source_entry_id AS entryId,space_id AS spaceId,space_name AS spaceName,content FROM personal_daily_source WHERE personal_daily_id=? ORDER BY space_id", row.id).toArray();
        return personalDailyStateSchema.parse({
            date, revision: row.revision, value: JSON.parse(row.content), conflictFields: JSON.parse(row.conflicts),
            sources: sources.map(({ content, ...source }) => ({ ...source, value: JSON.parse(content) })),
        });
    }

    /** Reads each source on its own, because Durable Object SQLite limits how many tables one UNION may join. */
    list(from: string, to: string, limit: number) {
        const dates = PersonalDailyRepository.activitySources.flatMap(({ table, column }) =>
            this.sql.exec<{ date: string }>("SELECT DISTINCT " + column + " AS date FROM " + table + " WHERE " + column + ">=? AND " + column + "<? ORDER BY date DESC LIMIT ?", from, to, limit).toArray().map(row => row.date));

        return [...new Set(dates)].sort().reverse().slice(0, limit).map(date => ({ date }));
    }

    importLegacy(date: string, sources: PersonalDailySource[]) {
        const { value, conflictFields } = PersonalDailyMerge.merge(date, sources);
        const id = this.sql.exec<{ id: number }>("INSERT INTO personal_daily(date,revision,content,conflicts) VALUES (?,1,?,?) RETURNING id", date, JSON.stringify(value), JSON.stringify(conflictFields)).one().id;

        for (const source of sources) {
            this.sql.exec("INSERT INTO personal_daily_source(personal_daily_id,source_entry_id,space_id,space_name,content) VALUES (?,?,?,?,?)", id, source.entryId, source.spaceId, source.spaceName, JSON.stringify(source.value));
        }
    }

    save(date: string, input: PersonalDailyUpdate) {
        return this.storage.transactionSync(() => {
            const current = this.read(date);
            if (current.revision !== input.expectedRevision) {
                throw new PersonalDailyConflict("Personal daily entry has changed");
            }
            if (current.conflictFields.length && !input.resolveMigration) {
                throw new PersonalDailyConflict("Review the migrated source records before resolving the shared day");
            }

            for (const space of input.spaces ?? []) {
                this.spaces.saveSpaceFields(space.spaceId, date, space.expected, space.value);
            }

            const value = PersonalDailyMerge.normalize(input.value);
            this.sql.exec("INSERT INTO personal_daily(date,revision,content,conflicts) VALUES (?,?,?,'[]') ON CONFLICT(date) DO UPDATE SET revision=excluded.revision,content=excluded.content,conflicts=excluded.conflicts", date, current.revision + 1, JSON.stringify(value));

            return this.read(date);
        });
    }
}
