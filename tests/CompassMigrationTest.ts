import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { Migration } from "../src/infrastructure/Migration.ts";
import { PlanningMigration } from "../src/infrastructure/PlanningMigration.ts";
import { SpaceJournalMigration } from "../src/infrastructure/SpaceJournalMigration.ts";
import { DirectGoalActionMigration } from "../src/infrastructure/DirectGoalActionMigration.ts";
import { ExecutionMigration } from "../src/infrastructure/ExecutionMigration.ts";
import { MetadataMigration } from "../src/infrastructure/MetadataMigration.ts";
import { CompassDimensionMigration } from "../src/infrastructure/CompassDimensionMigration.ts";
import { CompassDimensionRepository } from "../src/infrastructure/CompassDimensionRepository.ts";
import { SQLiteWorkspaceRepository } from "../src/infrastructure/WorkspaceRepository.ts";
import { PersonalDailyMigration } from "../src/infrastructure/PersonalDailyMigration.ts";
import { PersonalDailyRepository } from "../src/infrastructure/PersonalDailyRepository.ts";
import { PersonalTimeBlockMigration } from "../src/infrastructure/PersonalTimeBlockMigration.ts";
import { TimeBlockMigration } from "../src/infrastructure/TimeBlockMigration.ts";
import { TimeBlockRepository } from "../src/infrastructure/TimeBlockRepository.ts";
import { AccessMigration } from "../src/infrastructure/AccessMigration.ts";
import { PersonalAccessMigration } from "../src/infrastructure/PersonalAccessMigration.ts";
import { AccessRepository } from "../src/infrastructure/AccessRepository.ts";
import { AccessScope } from "../src/shared/AccessContracts.ts";
import { AccessPolicy } from "../src/domain/AccessPolicy.ts";
import { PersonalDailyConflict } from "../src/domain/PersonalDailyConflict.ts";

class MigrationDatabase {
    private readonly database = new DatabaseSync(":memory:");

    readonly sql = {
        exec: <T>(query: string, ...bindings: SQLInputValue[]) => {
            const rows = this.database.prepare(query).all(...bindings).map(row => ({ ...row })) as T[];

            return { toArray: () => rows, one: () => {
                assert.equal(rows.length, 1, "Expected exactly one row");
                return rows[0];
            } };
        },
    };

    readonly storage = this as unknown as DurableObjectStorage;

    transactionSync<T>(operation: () => T) {
        this.database.exec("BEGIN");
        try {
            const result = operation();
            this.database.exec("COMMIT");
            return result;
        } catch (error) {
            this.database.exec("ROLLBACK");
            throw error;
        }
    }

    close() {
        this.database.close();
    }
}

test("Migrating a configured compass preserves existing reflections, goal references and actions", () => {
    const database = new MigrationDatabase();
    const { storage, sql } = database;

    try {
        Migration.run(storage);
        PlanningMigration.run(storage);
        SpaceJournalMigration.run(storage);
        ExecutionMigration.run(storage);
        MetadataMigration.run(storage);

        const spaceId = sql.exec<{ id: number }>("SELECT id FROM space WHERE name=?", "企業").one().id;
        const compassId = sql.exec<{ id: number }>("SELECT id FROM compass WHERE space_id=?", spaceId).one().id;
        const itemId = sql.exec<{ id: number }>("SELECT id FROM compass_item WHERE compass_id=? AND position=1", compassId).one().id;
        const dimensionId = sql.exec<{ id: number }>("INSERT INTO dimension(space_id,name,position) VALUES (?,?,?) RETURNING id", spaceId, "自訂研發", 1).one().id;
        sql.exec("UPDATE compass_item SET label=? WHERE id=?", "自訂研發", itemId);

        const date = "2026-12-15";
        const dailyId = sql.exec<{ id: number }>("INSERT INTO daily_entry(space_id,date,journal,goal,weather,mood,water,exercise) VALUES (?,?,'','','','',0,0) RETURNING id", spaceId, date).one().id;
        const entryId = sql.exec<{ id: number }>("INSERT INTO compass_entry(daily_entry_id,compass_item_id,content) VALUES (?,?,?) RETURNING id", dailyId, itemId, "Existing reflection").one().id;
        const objectiveId = sql.exec<{ id: number }>("INSERT INTO objective(space_id,title,description) VALUES (?,?,'') RETURNING id", spaceId, "Existing goal").one().id;
        const executionId = sql.exec<{ id: number }>("INSERT INTO execution_record(space_id,business_date,content,created_at) VALUES (?,?,?,?) RETURNING id", spaceId, date, "Existing action", date + "T00:00:00Z").one().id;
        sql.exec("INSERT INTO compass_entry_objective(compass_entry_id,objective_id) VALUES (?,?)", entryId, objectiveId);
        sql.exec("INSERT INTO compass_execution(compass_entry_id,execution_record_id) VALUES (?,?)", entryId, executionId);

        CompassDimensionMigration.run(storage);

        const repository = new CompassDimensionRepository(storage);
        const original = repository.list(spaceId)[0];
        assert.deepEqual(original.items[0], { id: itemId, dimensionId, label: "自訂研發", position: 1 }, "Reuse the existing dimension and cell identity");

        const extraId = sql.exec<{ id: number }>("INSERT INTO dimension(space_id,name,position) VALUES (?,?,?) RETURNING id", spaceId, "Other work", 20).one().id;
        const replaced = repository.update(spaceId, compassId, { name: original.name, items: original.items.map(item => ({ dimensionId: item.position === 1 ? extraId : item.dimensionId, position: item.position })) });
        assert.equal(replaced.inactiveItems[0].id, itemId, "Replacing a primary dimension keeps the old cell reference");

        assert.deepEqual(new SQLiteWorkspaceRepository(storage).readDaily(spaceId, date)?.reflections, [{ itemId, content: "Existing reflection" }]);
        assert.equal(sql.exec<{ id: number }>("SELECT objective_id AS id FROM compass_entry_objective WHERE compass_entry_id=?", entryId).one().id, objectiveId);
        assert.equal(sql.exec<{ id: number }>("SELECT execution_record_id AS id FROM compass_execution WHERE compass_entry_id=?", entryId).one().id, executionId);

        repository.update(spaceId, compassId, { name: original.name, items: original.items.map(({ dimensionId, position }) => ({ dimensionId, position })) });
        CompassDimensionMigration.run(storage);
        assert.equal(repository.list(spaceId)[0].items[0].id, itemId, "Reselecting and restarting preserve the original identity");
        assert.equal(sql.exec("PRAGMA foreign_key_check").toArray().length, 0, "All historical references remain valid");
    } finally {
        database.close();
    }
});

test("A shared day preserves conflicting legacy inputs and existing time block identities through migration", () => {
    const database = new MigrationDatabase();
    const { storage, sql } = database;

    try {
        Migration.run(storage);
        PlanningMigration.run(storage);
        SpaceJournalMigration.run(storage);
        ExecutionMigration.run(storage);
        MetadataMigration.run(storage);
        CompassDimensionMigration.run(storage);
        TimeBlockMigration.run(storage);

        const [personal, business] = sql.exec<{ id: number }>("SELECT id FROM space ORDER BY id").toArray();
        const date = "2026-12-15";
        const legacy = new SQLiteWorkspaceRepository(storage);
        const first = sql.exec<{ id: number }>("INSERT INTO daily_entry(space_id,date,journal,goal,weather,mood,water,exercise) VALUES (?,?,?,'','晴朗','好',2,0) RETURNING id", personal.id, date, "Personal note").one();
        const second = sql.exec<{ id: number }>("INSERT INTO daily_entry(space_id,date,journal,goal,weather,mood,water,exercise) VALUES (?,?,?,'','晴朗','低落',4,0) RETURNING id", business.id, date, "Business note").one();
        const blockId = sql.exec<{ id: number }>("INSERT INTO time_block(space_id,business_date,title,start_minute,duration_minutes) VALUES (?,?,?,?,?) RETURNING id", business.id, date, "Existing meeting", 600, 30).one().id;

        const removedId = sql.exec<{ id: number }>("INSERT INTO time_block(space_id,business_date,title,start_minute,duration_minutes) VALUES (?,?,?,?,?) RETURNING id", personal.id, date, "Deleted appointment", 660, 30).one().id;
        sql.exec("DELETE FROM time_block WHERE id=?", removedId);

        PersonalDailyMigration.run(storage);
        PersonalTimeBlockMigration.run(storage);
        const days = new PersonalDailyRepository(storage);
        const imported = days.read(date);

        assert.equal(imported.value.weather, "晴朗", "Identical weather is merged automatically");
        assert.deepEqual(imported.conflictFields.sort(), ["journal", "mood", "water"], "Different values require an explicit owner decision");
        assert.deepEqual(imported.sources.map(source => [source.entryId, source.value.journal, source.value.water]), [[first.id, "Personal note", 2], [second.id, "Business note", 4]], "Every source value remains available");
        assert.throws(() => days.save(date, { expectedRevision: imported.revision, value: imported.value, resolveMigration: false }), PersonalDailyConflict, "An unresolved day cannot silently discard differing data");

        const value = { ...imported.value, journal: "Personal note\nBusiness note", mood: "好", water: 4 };
        const saved = days.save(date, { expectedRevision: imported.revision, value, resolveMigration: true });
        assert.deepEqual(saved.value, value, "Owner explicitly resolves the shared day");
        assert.deepEqual(saved.conflictFields, [], "Resolution closes the migration conflict");
        assert.deepEqual(saved.sources, imported.sources, "Resolution retains the original snapshots");
        assert.equal(legacy.readDaily(personal.id, date)?.journal, "Personal note");
        assert.equal(legacy.readDaily(business.id, date)?.journal, "Business note");

        const timeline = new TimeBlockRepository(storage);
        assert.deepEqual(timeline.listPersonal(date, date).map(block => [block.id, block.spaceId]), [[blockId, business.id]], "Migration keeps the existing time block and its source");
        const free = timeline.savePersonal(date, { spaceId: null, title: "Lunch", startMinute: 720, durationMinutes: 60, objectiveId: null, executionId: null });
        assert.equal(free.spaceId, null, "A personal appointment does not require a space");
        assert.ok(free.id > removedId, "Migration never reuses a previously issued time block ID");
        assert.equal(timeline.list(business.id, date, date).length, 1, "Space reads exclude unassigned personal activities");

        PersonalDailyMigration.run(storage);
        PersonalTimeBlockMigration.run(storage);
        assert.deepEqual(days.read(date), saved, "Migration is idempotent after the owner resolves a conflict");
        assert.equal(timeline.listPersonal(date, date).length, 2, "Restart does not duplicate appointments");
        assert.equal(sql.exec("PRAGMA foreign_key_check").toArray().length, 0, "Migration retains referential integrity");
    } finally {
        database.close();
    }
});

test("An issued legacy credential retains exactly its previous space and scope after migration", () => {
    const database = new MigrationDatabase();
    const { storage, sql } = database;

    try {
        Migration.run(storage);
        PlanningMigration.run(storage);
        SpaceJournalMigration.run(storage);
        AccessMigration.run(storage);
        const [personal, business] = sql.exec<{ id: number }>("SELECT id FROM space ORDER BY id").toArray();
        sql.exec("INSERT INTO access_token(space_id,name,digest,scopes,created_at,expires_at) VALUES (?,?,?,?,?,?)", business.id, "Existing assistant", "legacy-digest", JSON.stringify([AccessScope.Planning]), "2026-12-15T00:00:00Z", "2027-01-15T00:00:00Z");

        PersonalAccessMigration.run(storage);
        PersonalAccessMigration.run(storage);
        const repository = new AccessRepository(storage);
        const token = repository.find("legacy-digest", "2026-12-16T00:00:00Z")!;
        assert.equal(token.legacy, true);
        assert.deepEqual(token.grants, [{ spaceId: business.id, scopes: [AccessScope.Planning] }]);
        assert.deepEqual(token.personalScopes, []);
        assert.ok(AccessPolicy.authorize(new Request("https://example.invalid/api/v1/spaces/" + business.id + "/objectives"), token));
        assert.equal(AccessPolicy.authorize(new Request("https://example.invalid/api/v1/spaces/" + personal.id + "/objectives"), token), null);
        assert.equal(AccessPolicy.authorize(new Request("https://example.invalid/api/v1/personal/time-plan/2026-12-16"), token), null);
        assert.equal(repository.find("legacy-digest", "2027-01-16T00:00:00Z"), null);
        repository.revoke(token.id);
        assert.equal(repository.find("legacy-digest", "2026-12-16T00:00:00Z"), null);
    } finally {
        database.close();
    }
});

test("Explicit indefinite credentials survive future dates but remain revocable", () => {
    const database = new MigrationDatabase();
    const { storage, sql } = database;

    try {
        Migration.run(storage);
        PlanningMigration.run(storage);
        SpaceJournalMigration.run(storage);
        AccessMigration.run(storage);
        PersonalAccessMigration.run(storage);
        const spaceId = sql.exec<{ id: number }>("SELECT id FROM space ORDER BY id LIMIT 1").one().id;
        const repository = new AccessRepository(storage);
        const input = { name: "Permanent assistant", fullAccess: false, grants: [{ spaceId, scopes: [AccessScope.Execution] }], personalScopes: [], validDays: null };
        const token = repository.create(input, "indefinite-test", "2026-12-16T00:00:00Z", null);

        assert.equal(token.expiresAt, null);
        assert.deepEqual(repository.find("indefinite-test", "2099-01-01T00:00:00Z"), token);
        repository.revoke(token.id);
        assert.equal(repository.find("indefinite-test", "2099-01-01T00:00:00Z"), null);
    } finally {
        database.close();
    }
});

test("Direct goal action upgrade preserves existing execution facts and stable IDs", () => {
    const database = new MigrationDatabase();
    const { storage, sql } = database;

    try {
        Migration.run(storage);
        PlanningMigration.run(storage);
        SpaceJournalMigration.run(storage);
        ExecutionMigration.run(storage);
        const space = sql.exec<{ id: number }>("SELECT id FROM space ORDER BY id LIMIT 1").one();
        const event = sql.exec<{ id: number }>("INSERT INTO execution_record(space_id,business_date,content,created_at) VALUES (?,?,?,?) RETURNING id", space.id, "2026-12-17", "Original result", "2026-12-17T00:00:00Z").one();

        DirectGoalActionMigration.run(storage);
        DirectGoalActionMigration.run(storage);

        assert.deepEqual(sql.exec("SELECT id,content,direct_objective_id FROM execution_record WHERE id=?", event.id).one(), { id: event.id, content: "Original result", direct_objective_id: null });
        assert.equal(sql.exec("PRAGMA foreign_key_check").toArray().length, 0);
    } finally {
        database.close();
    }
});
