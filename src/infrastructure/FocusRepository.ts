import type { FocusRepository } from "../application/FocusService.ts";
import type { Focus, FocusInput, CheckIn, CheckInInput } from "../shared/PlanningContracts.ts";

enum CheckpointStatus {
    Pending = 1,
    Answered = 2,
    Cancelled = 3,
}

export class SQLiteFocusRepository implements FocusRepository {
    constructor(private readonly storage: DurableObjectStorage) {}

    private get sql() {
        return this.storage.sql;
    }

    private readFocus(spaceId: number, date: string) {
        return this.sql.exec<Focus>(
            "SELECT f.id,f.business_date AS date,f.objective_id AS objectiveId,f.outcome,f.budget_minutes AS budgetMinutes,f.next_action AS nextAction,f.reason,f.created_at AS createdAt,(SELECT due_at FROM checkpoint WHERE daily_focus_id=f.id AND status=? ORDER BY id DESC LIMIT 1) AS checkpointAt FROM daily_focus f WHERE f.space_id=? AND f.business_date=? AND f.active=1", CheckpointStatus.Pending, spaceId, date).toArray()[0] ?? null;
    }

    private addCheckpoint(focusId: number, dueAt: string | null, now: string) {
        if (dueAt === null) {
            return;
        }

        this.sql.exec("INSERT INTO checkpoint(daily_focus_id,due_at,status,created_at) VALUES (?,?,?,?)", focusId, new Date(dueAt).toISOString(), CheckpointStatus.Pending, now);
    }

    private readCheckIns(spaceId: number, date: string) {
        return this.sql.exec<CheckIn>(
            "SELECT c.id,c.daily_focus_id AS focusId,e.content AS outcome,c.blocker,c.next_action AS nextAction,c.forecast,e.human_effort_minutes AS effortMinutes,c.next_checkpoint_at AS checkpointAt,e.created_at AS createdAt FROM check_in c JOIN daily_focus f ON f.id=c.daily_focus_id JOIN execution_record e ON e.id=c.execution_record_id WHERE f.space_id=? AND f.business_date=? ORDER BY c.id DESC", spaceId, date).toArray();
    }

    read(spaceId: number, date: string) {
        return { focus: this.readFocus(spaceId, date), checkIns: this.readCheckIns(spaceId, date) };
    }

    save(spaceId: number, date: string, input: FocusInput) {
        return this.storage.transactionSync(() => {
            const objective = this.sql.exec<{ id: number }>(
                "SELECT os.id FROM objective_state os JOIN plan_version v ON v.id=os.plan_version_id JOIN planning_set s ON s.id=v.planning_set_id WHERE os.objective_id=? AND s.space_id=? AND v.version=(SELECT MAX(v2.version) FROM plan_version v2 WHERE v2.planning_set_id=s.id)", input.objectiveId, spaceId).toArray()[0];
            if (!objective) {
                throw new RangeError("Choose a published objective");
            }

            const current = this.readFocus(spaceId, date);
            const now = new Date().toISOString();
            if (current) {
                this.sql.exec("UPDATE checkpoint SET status=? WHERE daily_focus_id=? AND status=?", CheckpointStatus.Cancelled, current.id, CheckpointStatus.Pending);
                this.sql.exec("UPDATE daily_focus SET active=0 WHERE id=?", current.id);
            }

            const id = this.sql.exec<{ id: number }>(
                "INSERT INTO daily_focus(space_id,business_date,objective_id,objective_state_id,outcome,budget_minutes,next_action,reason,active,created_at) VALUES (?,?,?,?,?,?,?,?,1,?) RETURNING id",
                spaceId, date, input.objectiveId, objective.id, input.outcome, input.budgetMinutes, input.nextAction, input.reason, now).one().id;
            this.addCheckpoint(id, input.checkpointAt, now);

            return { ...input, id, date, createdAt: now };
        });
    }

    checkIn(spaceId: number, input: CheckInInput) {
        return this.storage.transactionSync(() => {
            const focus = this.sql.exec<{ id: number; date: string; objectiveId: number }>(
                "SELECT id,business_date AS date,objective_id AS objectiveId FROM daily_focus WHERE id=? AND space_id=? AND active=1", input.focusId, spaceId).toArray()[0];
            if (!focus) {
                throw new RangeError("The current focus has changed");
            }

            const now = new Date().toISOString();
            const checkpoint = this.sql.exec<{ id: number }>("SELECT id FROM checkpoint WHERE daily_focus_id=? AND status=? ORDER BY id DESC LIMIT 1", focus.id, CheckpointStatus.Pending).toArray()[0];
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
            this.addCheckpoint(focus.id, nextAt, now);

            return { ...input, checkpointAt: nextAt, id, createdAt: now };
        });
    }
}
