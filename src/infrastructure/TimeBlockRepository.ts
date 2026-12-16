import { PersonalTimeAccess } from "../domain/PersonalTimeAccess.ts";
import { GoalUpdateForbidden } from "../domain/GoalUpdateForbidden.ts";
import { TimePlanConflict } from "../domain/TimePlanConflict.ts";
import { timeBlockSchema, type TimeBlock, type TimeBlockInput, type TimePlanUpdate, type PersonalTimeBlock, type PersonalTimeBlockInput, type PersonalTimePlanUpdate } from "../shared/TimeBlockContracts.ts";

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

    private listBlocks(from: string, to: string, spaceId?: number) {
        const query = "SELECT " + TimeBlockRepository.columns + ",space_id AS spaceId FROM time_block WHERE business_date BETWEEN ? AND ?" + (spaceId === undefined ? "" : " AND space_id=?") + " ORDER BY business_date,start_minute,id";
        const bindings = spaceId === undefined ? [from, to] : [from, to, spaceId];

        return this.sql.exec<PersonalTimeBlock>(query, ...bindings).toArray();
    }

    list(spaceId: number, from: string, to: string) {
        this.requireSpace(spaceId);
        return this.listBlocks(from, to, spaceId).map(block => timeBlockSchema.parse(block));
    }

    listPersonal(from: string, to: string) {
        return this.listBlocks(from, to);
    }

    save(spaceId: number, date: string, input: TimeBlockInput, id?: number) {
        return this.storage.transactionSync(() => timeBlockSchema.parse(this.saveBlock(spaceId, date, input, id, false)));
    }

    savePersonal(date: string, input: PersonalTimeBlockInput, id?: number) {
        return this.storage.transactionSync(() => this.saveBlock(input.spaceId, date, input, id, true));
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
                this.saveBlock(spaceId, date, block, block.id, false);
            }

            return this.list(spaceId, date, date);
        });
    }

    updatePersonalPlan(date: string, input: PersonalTimePlanUpdate, access: PersonalTimeAccess) {
        return this.storage.transactionSync(() => {
            const blocks = this.listPersonal(date, date);
            if (access.snapshot(access.project(blocks)) !== access.snapshot(input.expected)) {
                throw new TimePlanConflict();
            }

            const existing = [...input.removeIds, ...input.upserts.flatMap(block => block.id === undefined ? [] : [block.id])];
            if (existing.some(id => !blocks.some(block => block.id === id && access.canRead(block.spaceId) && access.canWrite(block.spaceId))) ||
                input.upserts.some(block => !access.canWrite(block.spaceId))) {
                throw new GoalUpdateForbidden("Time block is outside the credential's writable scope");
            }

            for (const id of input.removeIds) {
                this.removePersonal(date, id);
            }

            for (const block of input.upserts) {
                this.saveBlock(block.spaceId, date, block, block.id, true);
            }

            return access.project(this.listPersonal(date, date));
        });
    }

    private snapshot(blocks: TimeBlock[]) {
        return JSON.stringify([...blocks].sort((left, right) => left.id - right.id).map(block => timeBlockSchema.parse(block)));
    }

    private saveBlock(spaceId: number | null, date: string, input: TimeBlockInput, id: number | undefined, personal: boolean) {
        if (spaceId !== null) {
            this.requireSpace(spaceId);
        }

        if (input.objectiveId !== null && !this.sql.exec("SELECT id FROM objective WHERE id=? AND space_id=?", input.objectiveId, spaceId).toArray().length) {
            throw new RangeError("Objective not found in space");
        }
        if (input.executionId !== null && !this.sql.exec("SELECT id FROM execution_record WHERE id=? AND space_id=? AND business_date=?", input.executionId, spaceId, date).toArray().length) {
            throw new RangeError("Action not found for date");
        }

        const fields = [input.title, input.startMinute, input.durationMinutes, input.objectiveId, input.executionId] as const;
        if (id === undefined) {
            if (spaceId !== null) {
                this.sql.exec("INSERT INTO daily_entry(space_id,date,journal,goal,weather,mood,water,exercise) VALUES (?,?,'','','','',0,0) ON CONFLICT(space_id,date) DO NOTHING", spaceId, date);
            }

            return this.sql.exec<PersonalTimeBlock>("INSERT INTO time_block(space_id,business_date,title,start_minute,duration_minutes,objective_id,execution_id) VALUES (?,?,?,?,?,?,?) RETURNING " + TimeBlockRepository.columns + ",space_id AS spaceId", spaceId, date, ...fields).one();
        }

        const row = this.sql.exec<PersonalTimeBlock>("UPDATE time_block SET space_id=?,title=?,start_minute=?,duration_minutes=?,objective_id=?,execution_id=? WHERE id=? AND business_date=? AND (? OR space_id IS ?) RETURNING " + TimeBlockRepository.columns + ",space_id AS spaceId", spaceId, ...fields, id, date, Number(personal), spaceId).toArray()[0];
        if (!row) {
            throw new RangeError("Time block not found");
        }
        return row;
    }

    remove(spaceId: number, date: string, id: number) {
        return this.removeBlock(date, id, spaceId);
    }

    removePersonal(date: string, id: number) {
        return this.removeBlock(date, id);
    }

    private removeBlock(date: string, id: number, spaceId?: number) {
        const query = "DELETE FROM time_block WHERE id=? AND business_date=?" + (spaceId === undefined ? "" : " AND space_id=?") + " RETURNING id";
        const bindings = spaceId === undefined ? [id, date] : [id, date, spaceId];
        const row = this.sql.exec<{ id: number }>(query, ...bindings).toArray()[0];
        if (!row) {
            throw new RangeError("Time block not found");
        }
        return row;
    }
}
