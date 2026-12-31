import type { FocusRepository } from "../application/FocusService.ts";
import type { Focus, FocusInput, CheckIn, CheckInInput } from "../shared/PlanningContracts.ts";
import type { BottleneckMark, FocusDay } from "../shared/BottleneckContracts.ts";
import { CheckpointStatus, type Checkpoint, type CheckpointScheduleInput, type ResumeInput, type ResumePoint, type WorkStateInput, type WorkState } from "../shared/FocusContracts.ts";
import type { ExecutionRepository } from "./ExecutionRepository.ts";
import { CheckpointConflict } from "../domain/CheckpointConflict.ts";

export class SQLiteFocusRepository implements FocusRepository {
    constructor(private readonly storage: DurableObjectStorage, private readonly execution: ExecutionRepository) {}

    private get sql() {
        return this.storage.sql;
    }

    private static readMark(value: number | null) {
        return value === null ? null : Boolean(value);
    }

    private static writeMark(value: boolean | null) {
        return value === null ? null : Number(value);
    }

    private readFocusHistory(spaceId: number, date: string) {
        return this.sql.exec<Omit<Focus, "onBottleneck"> & { active: number; onBottleneck: number | null }>(
            "SELECT f.id,f.active,f.business_date AS date,f.objective_id AS objectiveId,f.outcome,f.minimum_outcome AS minimumOutcome,f.work_estimate_minutes AS workEstimateMinutes,f.budget_minutes AS budgetMinutes,f.next_action AS nextAction,f.reason,f.created_at AS createdAt,f.on_bottleneck AS onBottleneck,(SELECT due_at FROM checkpoint WHERE daily_focus_id=f.id AND status=? ORDER BY id DESC LIMIT 1) AS checkpointAt FROM daily_focus f WHERE f.space_id=? AND f.business_date=? ORDER BY f.id DESC", CheckpointStatus.Pending, spaceId, date).toArray().map(row => ({ ...row, onBottleneck: SQLiteFocusRepository.readMark(row.onBottleneck) }));
    }

    private readFocus(spaceId: number, date: string) {
        const row = this.readFocusHistory(spaceId, date).find(item => item.active === 1);
        if (!row) {
            return null;
        }

        const { active, ...focus } = row;
        return focus;
    }

    private addCheckpoint(focusId: number, dueAt: string, now: string, reason = "", replacesCheckpointId: number | null = null, assistantTokenId: number | null = null) {
        return this.sql.exec<{ id: number }>("INSERT INTO checkpoint(daily_focus_id,due_at,status,created_at,reason,replaces_checkpoint_id,assistant_token_id) VALUES (?,?,?,?,?,?,?) RETURNING id", focusId, new Date(dueAt).toISOString(), CheckpointStatus.Pending, now, reason, replacesCheckpointId, assistantTokenId).one().id;
    }

    private pendingCheckpoint(focusId: number) {
        return this.sql.exec<{ id: number }>("SELECT id FROM checkpoint WHERE daily_focus_id=? AND status=? ORDER BY id DESC LIMIT 1", focusId, CheckpointStatus.Pending).toArray()[0];
    }

    private readCheckIns(spaceId: number, date: string) {
        return this.sql.exec<CheckIn>(
            "SELECT c.id,c.daily_focus_id AS focusId,f.objective_id AS objectiveId,e.id AS executionId,e.content AS outcome,c.blocker,c.next_action AS nextAction,c.forecast,e.human_effort_minutes AS effortMinutes,c.next_checkpoint_at AS checkpointAt,e.created_at AS createdAt FROM check_in c JOIN daily_focus f ON f.id=c.daily_focus_id JOIN execution_record e ON e.id=c.execution_record_id WHERE f.space_id=? AND f.business_date=? ORDER BY c.id DESC", spaceId, date).toArray();
    }

    read(spaceId: number, date: string) {
        const focus = this.readFocus(spaceId, date);
        const effortMinutes = focus === null ? null : this.sql.exec<{ total: number | null }>("SELECT SUM(e.human_effort_minutes) AS total FROM execution_record e WHERE e.space_id=? AND e.business_date=? AND EXISTS(SELECT 1 FROM execution_objective x WHERE x.execution_record_id=e.id AND x.objective_id=?)", spaceId, date, focus.objectiveId).one().total;
        return { focus, history: this.readFocusHistory(spaceId, date).map(({ active, ...item }) => item), checkIns: this.readCheckIns(spaceId, date), checkpoints: this.listCheckpoints(spaceId, date, date), effortMinutes };
    }

    private activeIds(date: string) {
        return this.sql.exec<{ id: number }>("SELECT id FROM daily_focus WHERE business_date=? AND active=1 ORDER BY id", date).toArray().map(row => row.id);
    }

    resolvePersonal(date: string, focusId: number, expectedIds: number[]) {
        return this.storage.transactionSync(() => {
            const current = this.activeIds(date);
            if (JSON.stringify(current) !== JSON.stringify([...expectedIds].sort((left, right) => left - right)) || !current.includes(focusId)) {
                throw new CheckpointConflict();
            }

            for (const id of current.filter(id => id !== focusId)) {
                this.deactivateFocus(id);
            }

            return { id: focusId };
        });
    }

    private deactivateFocus(focusId: number) {
        this.sql.exec("UPDATE checkpoint SET status=? WHERE daily_focus_id=? AND status=?", CheckpointStatus.Cancelled, focusId, CheckpointStatus.Pending);
        this.sql.exec("UPDATE daily_focus SET active=0 WHERE id=?", focusId);
    }

    clear(spaceId: number, date: string, focusId: number) {
        return this.storage.transactionSync(() => {
            const current = this.readFocus(spaceId, date);
            if (!current || current.id !== focusId || this.activeIds(date).length > 1) {
                throw new CheckpointConflict();
            }

            this.deactivateFocus(current.id);
            return { id: current.id };
        });
    }

    save(spaceId: number, date: string, input: FocusInput) {
        return this.storage.transactionSync(() => {
            const objective = this.sql.exec<{ id: number }>(
                "SELECT os.id FROM objective_state os JOIN plan_version v ON v.id=os.plan_version_id JOIN planning_set s ON s.id=v.planning_set_id WHERE os.objective_id=? AND s.space_id=? AND v.version=(SELECT MAX(v2.version) FROM plan_version v2 WHERE v2.planning_set_id=s.id)", input.objectiveId, spaceId).toArray()[0];
            if (!objective) {
                throw new RangeError("Choose a published objective");
            }

            const active = this.activeIds(date);
            if (active.length > 1) {
                throw new CheckpointConflict();
            }

            this.execution.ensureDirectActionInTransaction(spaceId, date, input.objectiveId);

            const current = this.readFocus(spaceId, date);
            const onBottleneck = current?.objectiveId === input.objectiveId ? current.onBottleneck : null;

            const now = new Date().toISOString();

            for (const id of active) {
                this.deactivateFocus(id);
            }

            const id = this.sql.exec<{ id: number }>(
                "INSERT INTO daily_focus(space_id,business_date,objective_id,objective_state_id,outcome,minimum_outcome,work_estimate_minutes,budget_minutes,next_action,reason,on_bottleneck,active,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,1,?) RETURNING id",
                spaceId, date, input.objectiveId, objective.id, input.outcome, input.minimumOutcome ?? "", input.workEstimateMinutes ?? null, input.budgetMinutes, input.nextAction, input.reason, SQLiteFocusRepository.writeMark(onBottleneck), now).one().id;
            if (input.checkpointAt !== null) {
                this.addCheckpoint(id, input.checkpointAt, now, input.reason);
            }

            return { ...input, id, date, createdAt: now, onBottleneck };
        });
    }

    markBottleneck(spaceId: number, date: string, { focusId, onBottleneck }: BottleneckMark) {
        return this.storage.transactionSync(() => {
            if (this.readFocus(spaceId, date)?.id !== focusId) {
                throw new CheckpointConflict();
            }

            this.sql.exec("UPDATE daily_focus SET on_bottleneck=? WHERE id=?", SQLiteFocusRepository.writeMark(onBottleneck), focusId);
            return this.readFocus(spaceId, date)!;
        });
    }

    listDays(spaceId: number, from: string, to: string): FocusDay[] {
        const blockers = this.sql.exec<{ date: string; blocker: string }>("SELECT f.business_date AS date,c.blocker FROM check_in c JOIN daily_focus f ON f.id=c.daily_focus_id WHERE f.space_id=? AND f.business_date BETWEEN ? AND ? AND c.blocker<>'' ORDER BY c.id", spaceId, from, to).toArray();
        const days = this.sql.exec<{ date: string; outcome: string; mark: number | null }>("SELECT business_date AS date,outcome,on_bottleneck AS mark FROM daily_focus WHERE space_id=? AND business_date BETWEEN ? AND ? AND active=1 ORDER BY business_date,id", spaceId, from, to).toArray();

        return days.map(({ date, outcome, mark }) => ({ date, outcome, onBottleneck: SQLiteFocusRepository.readMark(mark), blockers: blockers.filter(item => item.date === date).map(item => item.blocker) }));
    }

    checkIn(spaceId: number, input: CheckInInput) {
        return this.storage.transactionSync(() => {
            const focus = this.sql.exec<{ id: number; date: string; objectiveId: number }>(
                "SELECT id,business_date AS date,objective_id AS objectiveId FROM daily_focus WHERE id=? AND space_id=? AND active=1", input.focusId, spaceId).toArray()[0];
            if (!focus) {
                throw new RangeError("The current focus has changed");
            }
            if (this.activeIds(focus.date).length !== 1) {
                throw new CheckpointConflict();
            }

            const now = new Date().toISOString();
            const checkpoint = this.pendingCheckpoint(focus.id);
            const eventId = this.sql.exec<{ id: number }>(
                "INSERT INTO execution_record(space_id,business_date,content,human_effort_minutes,created_at) VALUES (?,?,?,?,?) RETURNING id", spaceId, focus.date, input.outcome, input.effortMinutes, now).one().id;
            this.sql.exec("INSERT INTO execution_objective(execution_record_id,objective_id) VALUES (?,?)", eventId, focus.objectiveId);

            const nextAt = input.checkpointAt === null ? null : new Date(input.checkpointAt).toISOString();
            const id = this.sql.exec<{ id: number }>(
                "INSERT INTO check_in(daily_focus_id,execution_record_id,checkpoint_id,blocker,next_action,forecast,next_checkpoint_at) VALUES (?,?,?,?,?,?,?) RETURNING id",
                focus.id, eventId, checkpoint?.id ?? null, input.blocker, input.nextAction, input.forecast, nextAt).one().id;
            if (checkpoint) {
                this.sql.exec("UPDATE checkpoint SET status=? WHERE id=?", CheckpointStatus.Answered, checkpoint.id);
            }
            if (nextAt !== null) {
                this.addCheckpoint(focus.id, nextAt, now, "", checkpoint?.id ?? null);
            }

            this.sql.exec("UPDATE daily_focus SET next_action=? WHERE id=?", input.nextAction, focus.id);

            return { ...input, checkpointAt: nextAt, id, objectiveId: focus.objectiveId, executionId: eventId, createdAt: now };
        });
    }

    scheduleCheckpoint(spaceId: number, date: string, input: CheckpointScheduleInput, assistantTokenId: number | null) {
        return this.storage.transactionSync(() => {
            const focus = this.readFocus(spaceId, date);
            if (!focus || focus.id !== input.focusId || this.activeIds(date).length !== 1) {
                throw new CheckpointConflict();
            }

            const pending = this.pendingCheckpoint(focus.id);
            if ((pending?.id ?? null) !== input.expectedCheckpointId) {
                throw new CheckpointConflict();
            }

            if (pending) {
                this.sql.exec("UPDATE checkpoint SET status=? WHERE id=?", CheckpointStatus.Cancelled, pending.id);
            }
            const id = this.addCheckpoint(focus.id, input.dueAt, new Date().toISOString(), input.reason, pending?.id ?? null, assistantTokenId);

            return this.sql.exec<Checkpoint>(this.checkpointQuery + " WHERE c.id=?", id).one();
        });
    }

    listCheckpoints(spaceId: number, from: string, to: string) {
        return this.sql.exec<Checkpoint>(this.checkpointQuery + " WHERE f.space_id=? AND f.business_date BETWEEN ? AND ? ORDER BY c.due_at,c.id", spaceId, from, to).toArray();
    }

    private readonly checkpointQuery = "SELECT c.id,c.daily_focus_id AS focusId,f.objective_id AS objectiveId,f.business_date AS date,c.due_at AS dueAt,c.status,c.created_at AS createdAt,c.reason,c.replaces_checkpoint_id AS replacesCheckpointId,c.assistant_token_id AS assistantTokenId,t.name AS assistantTokenName FROM checkpoint c JOIN daily_focus f ON f.id=c.daily_focus_id LEFT JOIN access_token t ON t.id=c.assistant_token_id";

    listWorkStates(spaceId: number, objectiveId?: number) {
        const columns = "w.id,w.objective_id AS objectiveId,w.status,w.note,w.created_at AS createdAt";
        const source = " FROM objective_work_state w JOIN objective o ON o.id=w.objective_id WHERE o.space_id=?";
        if (objectiveId !== undefined) {
            return this.sql.exec<WorkState>("SELECT " + columns + source + " AND w.objective_id=? ORDER BY w.id DESC", spaceId, objectiveId).toArray();
        }

        return this.sql.exec<WorkState>("SELECT " + columns + source + " AND w.id=(SELECT MAX(v.id) FROM objective_work_state v WHERE v.objective_id=w.objective_id) ORDER BY w.id DESC", spaceId).toArray();
    }

    saveWorkState(spaceId: number, objectiveId: number, value: WorkStateInput) {
        return this.storage.transactionSync(() => {
            const objective = this.sql.exec<{ id: number }>("SELECT o.id FROM objective o WHERE o.id=? AND o.space_id=? AND EXISTS(SELECT 1 FROM objective_state os JOIN plan_version v ON v.id=os.plan_version_id JOIN planning_set s ON s.id=v.planning_set_id WHERE os.objective_id=o.id AND v.version=(SELECT MAX(v2.version) FROM plan_version v2 WHERE v2.planning_set_id=s.id))", objectiveId, spaceId).toArray()[0];
            if (!objective) {
                throw new RangeError("Published objective not found");
            }

            const latest = this.listWorkStates(spaceId, objectiveId)[0];
            if (latest && latest.status === value.status && latest.note === value.note) {
                return latest;
            }

            const createdAt = new Date().toISOString();
            return this.sql.exec<WorkState>("INSERT INTO objective_work_state(objective_id,status,note,created_at) VALUES (?,?,?,?) RETURNING id,objective_id AS objectiveId,status,note,created_at AS createdAt", objectiveId, value.status, value.note, createdAt).one();
        });
    }

    listResumePoints(spaceId: number) {
        return this.sql.exec<ResumePoint>("SELECT r.id,r.objective_id AS objectiveId,r.content,r.blocker,r.next_action AS nextAction,r.reference,r.reason,r.resume_at AS resumeAt,r.created_at AS createdAt,r.resumed_at AS resumedAt FROM resume_point r JOIN objective o ON o.id=r.objective_id WHERE o.space_id=? ORDER BY r.id DESC", spaceId).toArray();
    }

    createResumePoint(spaceId: number, value: ResumeInput) {
        if (!this.sql.exec("SELECT id FROM objective WHERE id=? AND space_id=?", value.objectiveId, spaceId).toArray().length) {
            throw new RangeError("Objective not found");
        }

        const createdAt = new Date().toISOString();
        const id = this.sql.exec<{ id: number }>("INSERT INTO resume_point(objective_id,content,blocker,next_action,reference,reason,resume_at,created_at) VALUES (?,?,?,?,?,?,?,?) RETURNING id", value.objectiveId, value.content, value.blocker, value.nextAction, value.reference, value.reason, value.resumeAt, createdAt).one().id;
        return { ...value, id, createdAt, resumedAt: null };
    }

    resume(spaceId: number, id: number) {
        const resumedAt = new Date().toISOString();
        const row = this.sql.exec<{ id: number }>("UPDATE resume_point SET resumed_at=? WHERE id=? AND resumed_at IS NULL AND objective_id IN (SELECT id FROM objective WHERE space_id=?) RETURNING id", resumedAt, id, spaceId).toArray()[0];
        if (!row) {
            throw new RangeError("Active resume point not found");
        }
        return { id, resumedAt };
    }
}
