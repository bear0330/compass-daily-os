import { TEXT_LIMIT } from "../shared/TextLimits.ts";
import { ExecutionConflict } from "../domain/ExecutionConflict.ts";
import { ContinuationKind, type ActionWork, type ActionWorkUpdate, type ContinuationCandidate } from "../shared/ActionContracts.ts";
import { WorkStatus } from "../shared/FocusContracts.ts";
import { Completion, executionInputSchema, type ExecutionUpdate, type Metric, type ExecutionInput, type ExecutionRecord, type CompassGoal, type Target } from "../shared/ExecutionContracts.ts";
import type { GoalSnapshot } from "../shared/PlanningContracts.ts";
import { DirectGoalAction } from "../domain/DirectGoalAction.ts";
import type { GoalCompletionEvidence } from "../domain/GoalChoices.ts";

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
            this.ensureDirectActionInTransaction(spaceId, input.date, input.objectiveId, [input.itemId]);
            const link = this.listCompassGoals(spaceId, input.date).find(item => item.objectiveId === input.objectiveId && item.itemId === input.itemId);

            if (!link) {
                throw new Error("Compass goal link not found");
            }

            return link;
        });
    }

    ensureDirectAction(spaceId: number, date: string, objectiveId: number) {
        return this.storage.transactionSync(() => this.ensureDirectActionInTransaction(spaceId, date, objectiveId));
    }

    // The caller owns the transaction so selecting a core goal and creating its action are atomic.
    ensureDirectActionInTransaction(spaceId: number, date: string, objectiveId: number, requestedItems: number[] = []) {
        const goal = this.readGoal(spaceId, objectiveId);
        const records = this.list(spaceId, date, date, goal.id);
        const direct = DirectGoalAction.find(records, goal.id);

        const links = this.listCompassGoals(spaceId, date).filter(link => link.objectiveId === goal.id);
        const legacy = links.flatMap(link => DirectGoalAction.legacyCandidates(records, goal, link.itemId));
        const promoted = records.filter(record => record.checklist && !record.isCheckIn && record.dailyObjectiveId === goal.id && record.directObjectiveId == null);
        const candidates = [...new Map([...legacy, ...promoted].map(record => [record.id, record])).values()];

        if (!direct && candidates.length > 1) {
            throw new RangeError("Multiple matching historical actions; resolve the existing records before creating a direct action");
        }

        const itemIds = [...new Set([...links.map(link => link.itemId), ...requestedItems])];
        const action = direct ?? candidates[0] ?? this.saveRecord(spaceId, DirectGoalAction.input(goal, date, itemIds));

        if (!direct) {
            this.sql.exec("UPDATE execution_record SET direct_objective_id=? WHERE id=?", goal.id, action.id);
        }

        this.attachDirectAction(spaceId, date, goal.id, action.id, [...new Set([...action.compassItemIds, ...itemIds])]);

        return this.list(spaceId, date, date, goal.id).find(record => record.id === action.id)!;
    }

    private attachDirectAction(spaceId: number, date: string, objectiveId: number, executionId: number, itemIds: number[]) {
        return itemIds.map(itemId => {
            const entryId = this.ensureCompassEntry(spaceId, date, itemId);
            this.sql.exec("INSERT INTO compass_entry_objective(compass_entry_id,objective_id) VALUES (?,?) ON CONFLICT(compass_entry_id,objective_id) DO NOTHING", entryId, objectiveId);

            return this.attachExecution(entryId, executionId);
        });
    }

    private attachExecution(entryId: number, executionId: number) {
        return this.sql.exec<{ id: number }>("INSERT INTO compass_execution(compass_entry_id,execution_record_id) VALUES (?,?) ON CONFLICT(compass_entry_id,execution_record_id) DO UPDATE SET execution_record_id=excluded.execution_record_id RETURNING id", entryId, executionId).one().id;
    }

    private removeDirectGoalLinks(spaceId: number, date: string, objectiveId: number, retainedItems: number[] = []) {
        this.sql.exec("DELETE FROM compass_entry_objective WHERE objective_id=? AND compass_entry_id IN (SELECT c.id FROM compass_entry c JOIN daily_entry d ON d.id=c.daily_entry_id WHERE d.space_id=? AND d.date=? AND c.compass_item_id NOT IN (SELECT value FROM json_each(?)))", objectiveId, spaceId, date, JSON.stringify(retainedItems));
    }

    unlinkCompassGoal(spaceId: number, id: number) {
        this.storage.transactionSync(() => {
            const link = this.sql.exec<{ entryId: number; objectiveId: number; date: string }>("SELECT g.compass_entry_id AS entryId,g.objective_id AS objectiveId,d.date FROM compass_entry_objective g JOIN compass_entry c ON c.id=g.compass_entry_id JOIN daily_entry d ON d.id=c.daily_entry_id WHERE g.id=? AND d.space_id=?", id, spaceId).toArray()[0];
            if (!link) {
                return;
            }

            this.sql.exec("DELETE FROM compass_execution WHERE compass_entry_id=? AND execution_record_id IN (SELECT id FROM execution_record WHERE space_id=? AND business_date=? AND direct_objective_id=?)", link.entryId, spaceId, link.date, link.objectiveId);
            this.sql.exec("DELETE FROM compass_entry_objective WHERE id=?", id);
        });
    }

    linkCompassExecution(spaceId: number, itemId: number, executionId: number) {
        return this.storage.transactionSync(() => {
            const record = this.sql.exec<{ date: string; directGoalId: number | null }>("SELECT business_date AS date,direct_objective_id AS directGoalId FROM execution_record WHERE id=? AND space_id=?", executionId, spaceId).toArray()[0];
            if (!record) {
                throw new RangeError("Execution not found");
            }

            if (record.directGoalId !== null) {
                const [id] = this.attachDirectAction(spaceId, record.date, record.directGoalId, executionId, [itemId]);
                return { id };
            }

            const entryId = this.ensureCompassEntry(spaceId, record.date, itemId);
            return { id: this.attachExecution(entryId, executionId) };
        });
    }

    unlinkCompassExecution(spaceId: number, itemId: number, executionId: number) {
        return this.storage.transactionSync(() => {
            const record = this.sql.exec<{ date: string; directGoalId: number | null }>("SELECT business_date AS date,direct_objective_id AS directGoalId FROM execution_record WHERE id=? AND space_id=?", executionId, spaceId).toArray()[0];
            if (record?.directGoalId != null) {
                this.sql.exec("DELETE FROM compass_entry_objective WHERE objective_id=? AND compass_entry_id IN (SELECT c.id FROM compass_entry c JOIN daily_entry d ON d.id=c.daily_entry_id WHERE d.space_id=? AND d.date=? AND c.compass_item_id=?)", record.directGoalId, spaceId, record.date, itemId);
            }

            this.sql.exec("DELETE FROM compass_execution WHERE execution_record_id=? AND compass_entry_id IN (SELECT c.id FROM compass_entry c JOIN daily_entry d ON d.id=c.daily_entry_id WHERE d.space_id=? AND c.compass_item_id=?)", executionId, spaceId, itemId);
            return { itemId, executionId };
        });
    }

    deleteExecution(spaceId: number, id: number) {
        return this.storage.transactionSync(() => {
            const record = this.sql.exec<{ id: number; date: string; directGoalId: number | null }>("SELECT id,business_date AS date,direct_objective_id AS directGoalId FROM execution_record WHERE id=? AND space_id=? AND NOT EXISTS(SELECT 1 FROM check_in WHERE execution_record_id=execution_record.id)", id, spaceId).toArray()[0];
            if (!record) {
                throw new RangeError("Editable execution not found");
            }

            if (record.directGoalId !== null) {
                this.removeDirectGoalLinks(spaceId, record.date, record.directGoalId);
            }

            for (const table of ["execution_objective", "execution_label", "metric_log", "compass_execution"]) {
                this.sql.exec("DELETE FROM " + table + " WHERE execution_record_id=?", id);
            }
            this.sql.exec("DELETE FROM execution_record WHERE id=?", id);
            return { id };
        });
    }

    private hydrate(row: Omit<ExecutionRecord, "objectiveIds" | "labelIds" | "measurements" | "compassItemIds" | "isCheckIn" | "checklist"> & { isCheckIn: number; checklist: number }): ExecutionRecord {
        const objectiveIds = this.sql.exec<{ id: number }>("SELECT objective_id AS id FROM execution_objective WHERE execution_record_id=? ORDER BY id", row.id).toArray().map(item => item.id);
        const labelIds = this.sql.exec<{ id: number }>("SELECT label_id AS id FROM execution_label WHERE execution_record_id=? ORDER BY id", row.id).toArray().map(item => item.id);
        const measurements = this.sql.exec<{ metricId: number; value: number }>("SELECT metric_id AS metricId,value FROM metric_log WHERE execution_record_id=? ORDER BY id", row.id).toArray();
        const compassItemIds = this.sql.exec<{ id: number }>("SELECT c.compass_item_id AS id FROM compass_execution x JOIN compass_entry c ON c.id=x.compass_entry_id WHERE x.execution_record_id=? ORDER BY x.id", row.id).toArray().map(item => item.id);
        return { ...row, isCheckIn: Boolean(row.isCheckIn), checklist: Boolean(row.checklist), objectiveIds, labelIds, measurements, compassItemIds, work: this.actionWork(row.id), continuedFrom: this.sql.exec<{ date: string }>("SELECT source_date AS date FROM action_continuation WHERE execution_record_id=? ORDER BY id DESC LIMIT 1", row.id).toArray()[0]?.date ?? null };
    }

    list(spaceId: number, from: string, to: string, objectiveId?: number) {
        const rows = this.sql.exec<Omit<ExecutionRecord, "objectiveIds" | "labelIds" | "measurements" | "compassItemIds" | "isCheckIn" | "checklist"> & { isCheckIn: number; checklist: number }>(
            "SELECT e.id,e.business_date AS date,e.title,e.content,e.completion,e.checklist,e.daily_objective_id AS dailyObjectiveId,e.direct_objective_id AS directObjectiveId,e.created_at AS createdAt,e.human_effort_minutes AS effortMinutes,EXISTS(SELECT 1 FROM check_in c WHERE c.execution_record_id=e.id) AS isCheckIn FROM execution_record e WHERE e.space_id=? AND e.business_date BETWEEN ? AND ? AND (? IS NULL OR EXISTS(SELECT 1 FROM execution_objective x WHERE x.execution_record_id=e.id AND x.objective_id=?)) ORDER BY e.business_date,e.id", spaceId, from, to, objectiveId ?? null, objectiveId ?? null).toArray();
        return rows.map(row => this.hydrate(row));
    }

    goalCompletionEvidence(spaceId: number, date: string) {
        return this.sql.exec<GoalCompletionEvidence>(
            "SELECT x.objective_id AS objectiveId,e.business_date AS date,e.title,e.daily_objective_id AS dailyObjectiveId,e.direct_objective_id AS directObjectiveId,e.completion FROM execution_record e JOIN execution_objective x ON x.execution_record_id=e.id WHERE e.space_id=? AND e.business_date<=? AND e.checklist=1 ORDER BY e.business_date DESC,e.id DESC", spaceId, date).toArray();
    }

    save(spaceId: number, value: ExecutionInput, id?: number) {
        return this.storage.transactionSync(() => this.saveRecord(spaceId, value, id));
    }

    update(spaceId: number, id: number, input: ExecutionUpdate) {
        return this.storage.transactionSync(() => {
            const row = this.sql.exec<{ date: string }>("SELECT business_date AS date FROM execution_record WHERE id=? AND space_id=?", id, spaceId).toArray()[0];
            const record = row && this.list(spaceId, row.date, row.date).find(item => item.id === id);

            if (!record || record.isCheckIn) {
                throw new RangeError("Editable execution record not found");
            }

            const current = executionInputSchema.parse(record);
            if (JSON.stringify(current) !== JSON.stringify(input.expected)) {
                throw new ExecutionConflict();
            }

            return this.saveRecord(spaceId, executionInputSchema.parse({ ...current, ...input.changes }), id);
        });
    }

    private replaceLabels(spaceId: number, id: number, labelIds: number[]) {
        const available = new Set(this.sql.exec<{ id: number }>("SELECT id FROM label WHERE space_id=?", spaceId).toArray().map(label => label.id));
        if (labelIds.some(labelId => !available.has(labelId))) {
            throw new RangeError("Label not found in space");
        }

        this.sql.exec("DELETE FROM execution_label WHERE execution_record_id=?", id);
        for (const labelId of new Set(labelIds)) {
            this.sql.exec("INSERT INTO execution_label(execution_record_id,label_id) VALUES (?,?)", id, labelId);
        }
    }

    private saveRecord(spaceId: number, value: ExecutionInput, id?: number) {
        const existing = id === undefined ? undefined : this.sql.exec<{ goalId: number | null; directGoalId: number | null; date: string }>("SELECT daily_objective_id AS goalId,direct_objective_id AS directGoalId,business_date AS date FROM execution_record WHERE id=? AND space_id=?", id, spaceId).toArray()[0];
        const objectiveIds = new Set(value.objectiveIds);

        if (existing?.directGoalId != null && (value.date !== existing.date || !value.checklist)) {
            throw new RangeError("A direct daily action keeps its original date and checklist type");
        }
        for (const goalId of [existing?.goalId, existing?.directGoalId]) {
            if (goalId != null) {
                objectiveIds.add(goalId);
            }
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
            const work = this.actionWork(id);
            if (work && (value.completion === Completion.Done) !== (work.status === WorkStatus.Completed)) {
                this.sql.exec("INSERT INTO execution_work_state(execution_record_id,status,note,next_action,reference,created_at) VALUES (?,?,?,?,?,?)", id, value.completion === Completion.Done ? WorkStatus.Completed : WorkStatus.Ready, work.note, work.nextAction, work.reference, now);
            }
            for (const table of ["execution_objective", "metric_log", "compass_execution"]) {
                this.sql.exec("DELETE FROM " + table + " WHERE execution_record_id=?", id);
            }
        } else {
            recordId = this.sql.exec<{ id: number }>("INSERT INTO execution_record(space_id,business_date,title,content,completion,checklist,human_effort_minutes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?) RETURNING id", spaceId, value.date, value.title, value.content, value.completion, Number(value.checklist ?? false), value.effortMinutes ?? null, now, now).one().id;
        }

        for (const objectiveId of objectiveIds) {
            this.sql.exec("INSERT INTO execution_objective(execution_record_id,objective_id) VALUES (?,?)", recordId, objectiveId);
        }

        if (value.labelIds !== undefined) {
            this.replaceLabels(spaceId, recordId, value.labelIds);
        }

        for (const log of value.measurements) {
            this.sql.exec("INSERT INTO metric_log(execution_record_id,metric_id,value) VALUES (?,?,?)", recordId, log.metricId, log.value);
        }
        const itemIds = [...new Set(value.compassItemIds)];
        if (existing?.directGoalId != null) {
            this.removeDirectGoalLinks(spaceId, value.date, existing.directGoalId, itemIds);
            this.attachDirectAction(spaceId, value.date, existing.directGoalId, recordId, itemIds);
        } else {
            for (const itemId of itemIds) {
                const entryId = this.ensureCompassEntry(spaceId, value.date, itemId);
                this.attachExecution(entryId, recordId);
            }
        }

        return this.list(spaceId, value.date, value.date).find(record => record.id === recordId)!;
    }

    private actionWork(id: number) {
        return this.sql.exec<ActionWork>("SELECT id,status,note,next_action AS nextAction,reference,created_at AS createdAt FROM execution_work_state WHERE execution_record_id=? ORDER BY id DESC LIMIT 1", id).toArray()[0] ?? null;
    }

    saveActionWork(spaceId: number, id: number, input: ActionWorkUpdate) {
        return this.storage.transactionSync(() => {
            const record = this.sql.exec<{ date: string; content: string }>("SELECT business_date AS date,content FROM execution_record WHERE id=? AND space_id=? AND checklist=1", id, spaceId).toArray()[0];
            if (!record) {
                throw new RangeError("Checklist action not found");
            }
            if (input.contentChange && input.contentChange.expected !== record.content) {
                throw new ExecutionConflict();
            }

            const now = new Date().toISOString();
            this.sql.exec("INSERT INTO execution_work_state(execution_record_id,status,note,next_action,reference,created_at) VALUES (?,?,?,?,?,?)", id, input.status, input.note, input.nextAction, input.reference, now);
            this.sql.exec("UPDATE execution_record SET completion=?,content=?,updated_at=? WHERE id=?", input.status === WorkStatus.Completed ? Completion.Done : null, input.contentChange?.value ?? record.content, now, id);

            if (input.labelIds !== undefined) {
                this.replaceLabels(spaceId, id, input.labelIds);
            }

            return this.list(spaceId, record.date, record.date).find(item => item.id === id)!;
        });
    }

    continuationCandidates(spaceId: number, sourceDate: string, date: string, goals: GoalSnapshot[]) {
        const records = this.list(spaceId, sourceDate, sourceDate);
        const links = this.listCompassGoals(spaceId, sourceDate);
        const imported = this.sql.exec<{ kind: number; id: number }>("SELECT source_kind AS kind,source_id AS id FROM action_continuation WHERE space_id=? AND source_date=? AND target_date<=?", spaceId, sourceDate, date).toArray();
        const candidates: ContinuationCandidate[] = records.filter(record => record.checklist && record.completion !== Completion.Done).map(record => ({
            kind: ContinuationKind.Action, sourceId: record.id, title: record.title || "今日行動", sourceDate, itemIds: record.compassItemIds,
            objectiveIds: record.objectiveIds, labelIds: record.labelIds, work: record.work ?? null, previousContent: record.content,
        }));

        for (const goal of goals) {
            const related = records.filter(record => record.objectiveIds.includes(goal.id));
            if (related.some(record => record.directObjectiveId === goal.id || record.dailyObjectiveId === goal.id || record.directObjectiveId == null && record.checklist && record.title === goal.title || !record.checklist && record.completion === Completion.Done && record.objectiveIds.length === 1)) {
                continue;
            }
            candidates.push({ kind: ContinuationKind.Goal, sourceId: goal.id, title: goal.title, sourceDate,
                itemIds: links.filter(link => link.objectiveId === goal.id).map(link => link.itemId), objectiveIds: [goal.id], labelIds: [], work: null, previousContent: "" });
        }

        return candidates.filter(candidate => !imported.some(item => item.kind === candidate.kind && item.id === candidate.sourceId));
    }

    continueAction(spaceId: number, date: string, candidate: ContinuationCandidate) {
        return this.storage.transactionSync(() => {
            const existing = this.sql.exec<{ id: number }>("SELECT execution_record_id AS id FROM action_continuation WHERE space_id=? AND target_date=? AND source_date=? AND source_kind=? AND source_id=?", spaceId, date, candidate.sourceDate, candidate.kind, candidate.sourceId).toArray()[0];
            if (existing) {
                return this.list(spaceId, date, date).find(record => record.id === existing.id)!;
            }

            const source = candidate.kind === ContinuationKind.Action ? this.list(spaceId, candidate.sourceDate, candidate.sourceDate).find(record => record.id === candidate.sourceId && record.checklist && record.completion !== Completion.Done) : undefined;
            if (candidate.kind === ContinuationKind.Action && !source) {
                throw new RangeError("Unfinished action not found");
            }
            const directGoalId = source?.directObjectiveId ?? (candidate.kind === ContinuationKind.Goal ? candidate.sourceId : null);
            const direct = directGoalId == null ? undefined : DirectGoalAction.find(this.list(spaceId, date, date, directGoalId), directGoalId);
            const record = direct ?? this.saveRecord(spaceId, { date, title: candidate.kind === ContinuationKind.Goal ? ("執行" + candidate.title).slice(0, 120) : candidate.title, content: "", checklist: true, completion: null, effortMinutes: null,
                objectiveIds: candidate.objectiveIds, labelIds: candidate.labelIds, measurements: [], compassItemIds: candidate.itemIds });
            if (directGoalId != null) {
                if (!direct) {
                    this.sql.exec("UPDATE execution_record SET direct_objective_id=? WHERE id=?", directGoalId, record.id);
                }
                this.attachDirectAction(spaceId, date, directGoalId, record.id, candidate.itemIds);
            }
            if (!direct && source?.dailyObjectiveId != null) {
                this.sql.exec("UPDATE execution_record SET daily_objective_id=? WHERE id=?", source.dailyObjectiveId, record.id);
            }
            if (!direct && (candidate.work || candidate.previousContent)) {
                const work = candidate.work;
                this.sql.exec("INSERT INTO execution_work_state(execution_record_id,status,note,next_action,reference,created_at) VALUES (?,?,?,?,?,?)", record.id,
                    work?.status === WorkStatus.Completed ? WorkStatus.Ready : work?.status ?? WorkStatus.Ready,
                    [work?.note, candidate.previousContent].filter(Boolean).join("\n").slice(0, TEXT_LIMIT), work?.nextAction ?? "", work?.reference ?? "", new Date().toISOString());
            }
            this.sql.exec("INSERT INTO action_continuation(space_id,source_date,target_date,source_kind,source_id,execution_record_id) VALUES (?,?,?,?,?,?)", spaceId, candidate.sourceDate, date, candidate.kind, candidate.sourceId, record.id);
            return this.list(spaceId, date, date).find(item => item.id === record.id)!;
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
