import { Completion, type Metric, type ExecutionInput, type ExecutionRecord, type CompassGoal, type Target } from "../shared/ExecutionContracts.ts";
import type { GoalSnapshot } from "../shared/PlanningContracts.ts";

export class ExecutionRepository {
    constructor(private readonly storage: DurableObjectStorage) {}

    private get sql() {
        return this.storage.sql;
    }

    private requireObjective(spaceId: number, objectiveId: number) {
        if (!this.sql.exec("SELECT id FROM objective WHERE id=? AND space_id=?", objectiveId, spaceId).toArray().length) {
            throw new RangeError("Objective not found in space");
        }
    }

    private requirePublishedObjective(spaceId: number, objectiveId: number) {
        if (!this.sql.exec("SELECT os.id FROM objective_state os JOIN plan_version v ON v.id=os.plan_version_id JOIN planning_set s ON s.id=v.planning_set_id WHERE os.objective_id=? AND s.space_id=? AND v.version=(SELECT MAX(v2.version) FROM plan_version v2 WHERE v2.planning_set_id=s.id)", objectiveId, spaceId).toArray().length) {
            throw new RangeError("Select a published objective");
        }
    }

    private ensureCompassEntry(spaceId: number, date: string, itemId: number) {
        if (!this.sql.exec("SELECT ci.id FROM compass_item ci JOIN compass c ON c.id=ci.compass_id WHERE ci.id=? AND c.space_id=?", itemId, spaceId).toArray().length) {
            throw new RangeError("Compass item not found in space");
        }
        const dailyId = this.sql.exec<{ id: number }>("INSERT INTO daily_entry(space_id,date,journal,goal,weather,mood,water,exercise) VALUES (?,?,'','','','',0,0) ON CONFLICT(space_id,date) DO UPDATE SET date=excluded.date RETURNING id", spaceId, date).one().id;
        return this.sql.exec<{ id: number }>("INSERT INTO compass_entry(daily_entry_id,compass_item_id,content) VALUES (?,?,'') ON CONFLICT(daily_entry_id,compass_item_id) DO UPDATE SET compass_item_id=excluded.compass_item_id RETURNING id", dailyId, itemId).one().id;
    }

    listMetrics(spaceId: number) {
        return this.sql.exec<Metric>("SELECT id,name,unit FROM metric WHERE space_id=? ORDER BY id", spaceId).toArray();
    }

    createMetric(spaceId: number, value: Omit<Metric, "id">) {
        return this.sql.exec<Metric>("INSERT INTO metric(space_id,name,unit) VALUES (?,?,?) RETURNING id,name,unit", spaceId, value.name, value.unit).one();
    }

    listCompassGoals(spaceId: number, date: string) {
        return this.sql.exec<CompassGoal>("SELECT g.id,g.objective_id AS objectiveId,c.compass_item_id AS itemId,d.date FROM compass_entry_objective g JOIN compass_entry c ON c.id=g.compass_entry_id JOIN daily_entry d ON d.id=c.daily_entry_id WHERE d.space_id=? AND d.date=? ORDER BY g.id", spaceId, date).toArray();
    }

    linkCompassGoal(spaceId: number, input: Omit<CompassGoal, "id">) {
        return this.storage.transactionSync(() => {
            this.requirePublishedObjective(spaceId, input.objectiveId);
            const entryId = this.ensureCompassEntry(spaceId, input.date, input.itemId);
            const id = this.sql.exec<{ id: number }>("INSERT INTO compass_entry_objective(compass_entry_id,objective_id) VALUES (?,?) ON CONFLICT(compass_entry_id,objective_id) DO UPDATE SET objective_id=excluded.objective_id RETURNING id", entryId, input.objectiveId).one().id;
            return { ...input, id };
        });
    }

    unlinkCompassGoal(spaceId: number, id: number) {
        this.sql.exec("DELETE FROM compass_entry_objective WHERE id=? AND compass_entry_id IN (SELECT c.id FROM compass_entry c JOIN daily_entry d ON d.id=c.daily_entry_id WHERE d.space_id=?)", id, spaceId);
    }

    linkCompassExecution(spaceId: number, itemId: number, executionId: number) {
        return this.storage.transactionSync(() => {
            const record = this.sql.exec<{ date: string }>("SELECT business_date AS date FROM execution_record WHERE id=? AND space_id=?", executionId, spaceId).toArray()[0];
            if (!record) {
                throw new RangeError("Execution not found");
            }

            const entryId = this.ensureCompassEntry(spaceId, record.date, itemId);
            const id = this.sql.exec<{ id: number }>("INSERT INTO compass_execution(compass_entry_id,execution_record_id) VALUES (?,?) ON CONFLICT(compass_entry_id,execution_record_id) DO UPDATE SET execution_record_id=excluded.execution_record_id RETURNING id", entryId, executionId).one().id;
            return { id };
        });
    }

    unlinkCompassExecution(spaceId: number, itemId: number, executionId: number) {
        this.sql.exec("DELETE FROM compass_execution WHERE execution_record_id=? AND compass_entry_id IN (SELECT c.id FROM compass_entry c JOIN daily_entry d ON d.id=c.daily_entry_id WHERE d.space_id=? AND c.compass_item_id=?)", executionId, spaceId, itemId);
        return { itemId, executionId };
    }

    deleteExecution(spaceId: number, id: number) {
        return this.storage.transactionSync(() => {
            const record = this.sql.exec<{ id: number }>("SELECT id FROM execution_record WHERE id=? AND space_id=? AND NOT EXISTS(SELECT 1 FROM check_in WHERE execution_record_id=execution_record.id)", id, spaceId).toArray()[0];
            if (!record) {
                throw new RangeError("Editable execution not found");
            }

            for (const table of ["execution_objective", "metric_log", "compass_execution"]) {
                this.sql.exec("DELETE FROM " + table + " WHERE execution_record_id=?", id);
            }
            this.sql.exec("DELETE FROM execution_record WHERE id=?", id);
            return { id };
        });
    }

    private hydrate(row: Omit<ExecutionRecord, "objectiveIds" | "measurements" | "compassItemIds" | "isCheckIn" | "checklist"> & { isCheckIn: number; checklist: number }): ExecutionRecord {
        const objectiveIds = this.sql.exec<{ id: number }>("SELECT objective_id AS id FROM execution_objective WHERE execution_record_id=? ORDER BY id", row.id).toArray().map(item => item.id);
        const measurements = this.sql.exec<{ metricId: number; value: number }>("SELECT metric_id AS metricId,value FROM metric_log WHERE execution_record_id=? ORDER BY id", row.id).toArray();
        const compassItemIds = this.sql.exec<{ id: number }>("SELECT c.compass_item_id AS id FROM compass_execution x JOIN compass_entry c ON c.id=x.compass_entry_id WHERE x.execution_record_id=? ORDER BY x.id", row.id).toArray().map(item => item.id);
        return { ...row, isCheckIn: Boolean(row.isCheckIn), checklist: Boolean(row.checklist), objectiveIds, measurements, compassItemIds };
    }

    list(spaceId: number, from: string, to: string, objectiveId?: number) {
        const rows = this.sql.exec<Omit<ExecutionRecord, "objectiveIds" | "measurements" | "compassItemIds" | "isCheckIn" | "checklist"> & { isCheckIn: number; checklist: number }>(
            "SELECT e.id,e.business_date AS date,e.title,e.content,e.completion,e.checklist,e.daily_objective_id AS dailyObjectiveId,e.created_at AS createdAt,e.human_effort_minutes AS effortMinutes,EXISTS(SELECT 1 FROM check_in c WHERE c.execution_record_id=e.id) AS isCheckIn FROM execution_record e WHERE e.space_id=? AND e.business_date BETWEEN ? AND ? AND (? IS NULL OR EXISTS(SELECT 1 FROM execution_objective x WHERE x.execution_record_id=e.id AND x.objective_id=?)) ORDER BY e.business_date,e.id", spaceId, from, to, objectiveId ?? null, objectiveId ?? null).toArray();
        return rows.map(row => this.hydrate(row));
    }

    save(spaceId: number, value: ExecutionInput, id?: number) {
        return this.storage.transactionSync(() => {
            const linkedGoal = id === undefined ? undefined : this.sql.exec<{ goalId: number | null }>("SELECT daily_objective_id AS goalId FROM execution_record WHERE id=? AND space_id=?", id, spaceId).toArray()[0]?.goalId;
            const objectiveIds = new Set(value.objectiveIds);
            if (linkedGoal != null) {
                objectiveIds.add(linkedGoal);
            }
            for (const objectiveId of objectiveIds) {
                this.requireObjective(spaceId, objectiveId);
            }
            const metrics = new Set(this.listMetrics(spaceId).map(metric => metric.id));
            if (value.measurements.some(log => !metrics.has(log.metricId))) {
                throw new RangeError("Metric not found in space");
            }

            const now = new Date().toISOString();
            let recordId: number;
            if (id !== undefined) {
                if (!this.sql.exec("SELECT id FROM execution_record WHERE id=? AND space_id=? AND NOT EXISTS(SELECT 1 FROM check_in WHERE execution_record_id=execution_record.id)", id, spaceId).toArray().length) {
                    throw new RangeError("Editable execution record not found");
                }
                this.sql.exec("UPDATE execution_record SET business_date=?,title=?,content=?,completion=?,checklist=?,human_effort_minutes=?,updated_at=? WHERE id=?", value.date, value.title, value.content, value.completion, Number(value.checklist ?? false), value.effortMinutes ?? null, now, id);
                recordId = id;
                for (const table of ["execution_objective", "metric_log", "compass_execution"]) {
                    this.sql.exec("DELETE FROM " + table + " WHERE execution_record_id=?", id);
                }
            } else {
                recordId = this.sql.exec<{ id: number }>("INSERT INTO execution_record(space_id,business_date,title,content,completion,checklist,human_effort_minutes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?) RETURNING id", spaceId, value.date, value.title, value.content, value.completion, Number(value.checklist ?? false), value.effortMinutes ?? null, now, now).one().id;
            }

            for (const objectiveId of objectiveIds) {
                this.sql.exec("INSERT INTO execution_objective(execution_record_id,objective_id) VALUES (?,?)", recordId, objectiveId);
            }
            for (const log of value.measurements) {
                this.sql.exec("INSERT INTO metric_log(execution_record_id,metric_id,value) VALUES (?,?,?)", recordId, log.metricId, log.value);
            }
            for (const itemId of new Set(value.compassItemIds)) {
                const entryId = this.ensureCompassEntry(spaceId, value.date, itemId);
                this.sql.exec("INSERT INTO compass_execution(compass_entry_id,execution_record_id) VALUES (?,?)", entryId, recordId);
            }

            return this.list(spaceId, value.date, value.date).find(record => record.id === recordId)!;
        });
    }

    readGoal(spaceId: number, objectiveId: number, versionId?: number): GoalSnapshot {
        const row = this.sql.exec<{ payload: string }>("SELECT os.payload FROM objective_state os JOIN plan_version v ON v.id=os.plan_version_id JOIN planning_set s ON s.id=v.planning_set_id WHERE os.objective_id=? AND s.space_id=? AND ((? IS NOT NULL AND v.id=?) OR (? IS NULL AND v.version=(SELECT MAX(v2.version) FROM plan_version v2 WHERE v2.planning_set_id=s.id)))", objectiveId, spaceId, versionId ?? null, versionId ?? null, versionId ?? null).toArray()[0];
        if (!row) {
            throw new RangeError("Objective version not found");
        }
        return JSON.parse(row.payload) as GoalSnapshot;
    }

    measurements(spaceId: number, objectiveId: number, target: Target, from: string, to: string) {
        const explicit = target.sourceObjectiveIds ?? [];
        const sources = explicit.length ? explicit : target.metricId === null ? [objectiveId] : [];
        const sourceFilter = " AND (?=0 OR EXISTS(SELECT 1 FROM execution_objective x WHERE x.execution_record_id=e.id AND x.objective_id IN (SELECT value FROM json_each(?))))";
        const sourceParameters = [sources.length, JSON.stringify(sources)] as const;
        if (target.metricId !== null) {
            return this.sql.exec<{ value: number }>("SELECT m.value FROM metric_log m JOIN execution_record e ON e.id=m.execution_record_id WHERE e.space_id=? AND m.metric_id=? AND e.business_date BETWEEN ? AND ? AND (e.checklist=0 OR e.completion=" + Completion.Done + ")" + sourceFilter + " ORDER BY e.business_date,e.id,m.id", spaceId, target.metricId, from, to, ...sourceParameters).toArray().map(row => row.value);
        }

        const records = this.sql.exec<{ completion: Completion }>("SELECT e.completion FROM execution_record e WHERE e.space_id=? AND e.business_date BETWEEN ? AND ? AND e.completion IS NOT NULL AND (e.checklist=0 OR e.completion=" + Completion.Done + ")" + sourceFilter + " ORDER BY e.business_date,e.id", spaceId, from, to, ...sourceParameters).toArray();
        return records.map(row => Number(row.completion === Completion.Done));
    }
}
