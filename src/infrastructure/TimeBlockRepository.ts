import { TimePlanConflict } from "../domain/TimePlanConflict.ts";
import { timeBlockSchema, type TimeBlock, type TimeBlockInput, type TimePlanUpdate } from "../shared/TimeBlockContracts.ts";

export class TimeBlockRepository {
    constructor(private readonly storage: DurableObjectStorage) {}

    private get sql() {
        return this.storage.sql;
    }

    private static readonly columns = "id,business_date AS date,title,start_minute AS startMinute,duration_minutes AS durationMinutes,objective_id AS objectiveId,execution_id AS executionId";

    private requireSpace(spaceId: number) {
        if (!this.sql.exec("SELECT id FROM space WHERE id=?", spaceId).toArray().length) {
            throw new RangeError("Space not found");
        }
    }

    list(spaceId: number, from: string, to: string) {
        this.requireSpace(spaceId);
        return this.sql.exec<TimeBlock>("SELECT " + TimeBlockRepository.columns + " FROM time_block WHERE space_id=? AND business_date BETWEEN ? AND ? ORDER BY business_date,start_minute,id", spaceId, from, to).toArray();
    }

    save(spaceId: number, date: string, input: TimeBlockInput, id?: number) {
        return this.storage.transactionSync(() => this.saveBlock(spaceId, date, input, id));
    }

    updatePlan(spaceId: number, date: string, input: TimePlanUpdate) {
        return this.storage.transactionSync(() => {
            const current = this.list(spaceId, date, date);
            if (this.snapshot(current) !== this.snapshot(input.expectedBlocks)) {
                throw new TimePlanConflict();
            }

            for (const id of input.removeIds) {
                this.remove(spaceId, date, id);
            }

            for (const block of input.upserts) {
                this.saveBlock(spaceId, date, block, block.id);
            }

            return this.list(spaceId, date, date);
        });
    }

    private snapshot(blocks: TimeBlock[]) {
        return JSON.stringify([...blocks].sort((left, right) => left.id - right.id).map(block => timeBlockSchema.parse(block)));
    }

    private saveBlock(spaceId: number, date: string, input: TimeBlockInput, id?: number) {
        this.requireSpace(spaceId);

        if (input.objectiveId !== null && !this.sql.exec("SELECT id FROM objective WHERE id=? AND space_id=?", input.objectiveId, spaceId).toArray().length) {
            throw new RangeError("Objective not found in space");
        }
        if (input.executionId !== null && !this.sql.exec("SELECT id FROM execution_record WHERE id=? AND space_id=? AND business_date=?", input.executionId, spaceId, date).toArray().length) {
            throw new RangeError("Action not found for date");
        }

        const fields = [input.title, input.startMinute, input.durationMinutes, input.objectiveId, input.executionId] as const;
        if (id === undefined) {
            this.sql.exec("INSERT INTO daily_entry(space_id,date,journal,goal,weather,mood,water,exercise) VALUES (?,?,'','','','',0,0) ON CONFLICT(space_id,date) DO NOTHING", spaceId, date);
            return this.sql.exec<TimeBlock>("INSERT INTO time_block(space_id,business_date,title,start_minute,duration_minutes,objective_id,execution_id) VALUES (?,?,?,?,?,?,?) RETURNING " + TimeBlockRepository.columns, spaceId, date, ...fields).one();
        }

        const row = this.sql.exec<TimeBlock>("UPDATE time_block SET title=?,start_minute=?,duration_minutes=?,objective_id=?,execution_id=? WHERE id=? AND space_id=? AND business_date=? RETURNING " + TimeBlockRepository.columns, ...fields, id, spaceId, date).toArray()[0];
        if (!row) {
            throw new RangeError("Time block not found");
        }
        return row;
    }

    remove(spaceId: number, date: string, id: number) {
        const row = this.sql.exec<{ id: number }>("DELETE FROM time_block WHERE id=? AND space_id=? AND business_date=? RETURNING id", id, spaceId, date).toArray()[0];
        if (!row) {
            throw new RangeError("Time block not found");
        }
        return row;
    }
}
