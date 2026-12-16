import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { Migration } from "../src/infrastructure/Migration.ts";
import { PlanningMigration } from "../src/infrastructure/PlanningMigration.ts";
import { SpaceJournalMigration } from "../src/infrastructure/SpaceJournalMigration.ts";
import { ExecutionMigration } from "../src/infrastructure/ExecutionMigration.ts";
import { MetadataMigration } from "../src/infrastructure/MetadataMigration.ts";
import { CompassDimensionMigration } from "../src/infrastructure/CompassDimensionMigration.ts";
import { CompassDimensionRepository } from "../src/infrastructure/CompassDimensionRepository.ts";
import { SQLiteWorkspaceRepository } from "../src/infrastructure/WorkspaceRepository.ts";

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
