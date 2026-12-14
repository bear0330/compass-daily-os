import type { PlanningRepository } from "../application/PlanningService.ts";
import { PlanningCalendar } from "../domain/PlanningCalendar.ts";
import { CustomFieldRepository, AssignmentScope } from "./CustomFieldRepository.ts";
import { CustomFieldValidation } from "../domain/CustomFieldValidation.ts";
import { StructuredValue } from "../shared/StructuredValue.ts";
import type { FieldAssignment } from "../shared/CustomFieldContracts.ts";
import { SpaceJournalMigration } from "./SpaceJournalMigration.ts";
import { goalSchema, type Goal, type GoalSnapshot, type DraftInput, type Dimension, type Label, type Space, type PlanVersion, type VersionSnapshot } from "../shared/PlanningContracts.ts";

export class SQLitePlanningRepository implements PlanningRepository {
    private readonly customFields: CustomFieldRepository;

    constructor(private readonly storage: DurableObjectStorage) {
        this.customFields = new CustomFieldRepository(storage);
    }

    private get sql() {
        return this.storage.sql;
    }

    private requireSpace(spaceId: number) {
        if (!this.sql.exec("SELECT id FROM space WHERE id=?", spaceId).toArray().length) {
            throw new RangeError("Space not found");
        }
    }

    private getDraft(spaceId: number) {
        return this.sql.exec<{ id: number; revision: number; active: number }>(
            "INSERT INTO planning_draft(space_id) VALUES (?) ON CONFLICT(space_id) DO UPDATE SET space_id=excluded.space_id RETURNING id,revision,active", spaceId).one();
    }

    private readGoals(query: string, id: number): GoalSnapshot[] {
        return this.sql.exec<{ stateId: number; payload: string }>(query, id).toArray().map(row => ({ ...JSON.parse(row.payload) as GoalSnapshot, customFields: this.customFields.read(AssignmentScope.Objective, row.stateId) }));
    }

    private readPublished(spaceId: number) {
        return this.readGoals("SELECT os.id AS stateId,os.payload FROM objective_state os JOIN plan_version v ON v.id=os.plan_version_id JOIN planning_set s ON s.id=v.planning_set_id WHERE s.space_id=? AND v.version=(SELECT MAX(v2.version) FROM plan_version v2 WHERE v2.planning_set_id=s.id) ORDER BY os.objective_id", spaceId);
    }

    private group(goals: GoalSnapshot[]) {
        const groups = new Map<string, GoalSnapshot[]>();
        for (const goal of goals) {
            const key = PlanningCalendar.setKey(goal);
            const group = groups.get(key) ?? [];
            group.push(goal);
            groups.set(key, group);
        }
        return groups;
    }

    private insertState(goal: GoalSnapshot, versionId: number | null, draftId: number | null) {
        const { customFields, ...payload } = goal;
        const id = this.sql.exec<{ id: number }>("INSERT INTO objective_state(objective_id,plan_version_id,planning_draft_id,payload) VALUES (?,?,?,?) RETURNING id", goal.id, versionId, draftId, JSON.stringify(payload)).one().id;
        this.customFields.replace(AssignmentScope.Objective, id, customFields ?? []);
    }

    listSpaces() {
        return this.sql.exec<Space>("SELECT id,name,source_dimension_id AS sourceDimensionId FROM space ORDER BY id").toArray();
    }

    createSpace(value: { name: string; sourceDimensionId: number | null }) {
        return this.storage.transactionSync(() => {
            const space = this.sql.exec<Space>("INSERT INTO space(name,source_dimension_id) VALUES (?,?) RETURNING id,name,source_dimension_id AS sourceDimensionId", value.name, value.sourceDimensionId).one();
            SpaceJournalMigration.seedCompass(this.storage, space.id);
            return space;
        });
    }

    createDimension(spaceId: number, name: string) {
        this.requireSpace(spaceId);
        return this.sql.exec<Dimension>("INSERT INTO dimension(space_id,name) VALUES (?,?) RETURNING id,name", spaceId, name).one();
    }

    updateDimension(spaceId: number, id: number, name: string) {
        return this.sql.exec<Dimension>("UPDATE dimension SET name=? WHERE id=? AND space_id=? RETURNING id,name", name, id, spaceId).one();
    }

    createLabel(spaceId: number, value: { name: string; color: string }) {
        this.requireSpace(spaceId);
        return this.sql.exec<Label>("INSERT INTO label(space_id,name,color) VALUES (?,?,?) RETURNING id,name,color", spaceId, value.name, value.color).one();
    }

    updateLabel(spaceId: number, id: number, value: { name: string; color: string }) {
        return this.sql.exec<Label>("UPDATE label SET name=?,color=? WHERE id=? AND space_id=? RETURNING id,name,color", value.name, value.color, id, spaceId).one();
    }

    allocateGoal(spaceId: number) {
        this.requireSpace(spaceId);
        return this.sql.exec<{ id: number }>("INSERT INTO objective(space_id,title,description) VALUES (?,'','') RETURNING id", spaceId).one().id;
    }

    private collectionFields(spaceId: number, draftId?: number) {
        const result: Record<string, FieldAssignment[]> = {};
        if (draftId !== undefined) {
            const keys = this.sql.exec<{ key: string }>("SELECT DISTINCT set_key AS key FROM custom_field_assignment WHERE planning_draft_id=?", draftId).toArray();
            for (const row of keys) {
                result[row.key] = this.customFields.read(AssignmentScope.Draft, draftId, row.key);
            }
            return result;
        }

        const rows = this.sql.exec<{ id: number; key: string }>("SELECT v.id,s.set_key AS key FROM plan_version v JOIN planning_set s ON s.id=v.planning_set_id WHERE s.space_id=? AND v.version=(SELECT MAX(v2.version) FROM plan_version v2 WHERE v2.planning_set_id=s.id)", spaceId).toArray();
        for (const row of rows) {
            const assignments = this.customFields.read(AssignmentScope.Version, row.id);
            if (assignments.length) {
                result[row.key] = assignments;
            }
        }
        return result;
    }

    read(spaceId: number, draft = true) {
        this.requireSpace(spaceId);
        const state = this.getDraft(spaceId);
        const goals = draft && state.active
            ? this.readGoals("SELECT id AS stateId,payload FROM objective_state WHERE planning_draft_id=? ORDER BY objective_id", state.id)
            : this.readPublished(spaceId);
        const versions = this.sql.exec<PlanVersion>("SELECT v.id,s.set_key AS setKey,v.version,v.created_at AS createdAt FROM plan_version v JOIN planning_set s ON s.id=v.planning_set_id WHERE s.space_id=? ORDER BY v.id DESC", spaceId).toArray();
        const dimensions = this.sql.exec<Dimension>("SELECT id,name FROM dimension WHERE space_id=? ORDER BY id", spaceId).toArray();
        const labels = this.sql.exec<Label>("SELECT id,name,color FROM label WHERE space_id=? ORDER BY id", spaceId).toArray();

        return { revision: state.revision, goals, versions, dimensions, labels, hasDraft: Boolean(state.active), collectionFields: this.collectionFields(spaceId, draft && state.active ? state.id : undefined) };
    }

    readVersion(spaceId: number, versionId: number) {
        const version = this.sql.exec<PlanVersion>("SELECT v.id,s.set_key AS setKey,v.version,v.created_at AS createdAt FROM plan_version v JOIN planning_set s ON s.id=v.planning_set_id WHERE v.id=? AND s.space_id=?", versionId, spaceId).toArray()[0];
        if (!version) {
            throw new RangeError("Version not found");
        }
        return { version, goals: this.readGoals("SELECT id AS stateId,payload FROM objective_state WHERE plan_version_id=? ORDER BY objective_id", versionId), customFields: this.customFields.read(AssignmentScope.Version, versionId) };
    }

    private snapshot(spaceId: number, goals: Goal[]) {
        const state = this.read(spaceId, false);
        const ids = new Set(this.sql.exec<{ id: number }>("SELECT id FROM objective WHERE space_id=?", spaceId).toArray().map(row => row.id));
        const dimensions = new Map(state.dimensions.map(item => [item.id, item]));
        const labels = new Map(state.labels.map(item => [item.id, item]));
        const titles = new Map(goals.map(goal => [goal.id, goal.title]));
        const metricIds = new Set(this.sql.exec<{ id: number }>("SELECT id FROM metric WHERE space_id=?", spaceId).toArray().map(row => row.id));

        return goals.map(goal => {
            if (!ids.has(goal.id) || (goal.dimensionId !== null && !dimensions.has(goal.dimensionId)) || goal.labelIds.some(id => !labels.has(id))) {
                throw new RangeError("Invalid space reference");
            }
            if (goal.targets?.some(target => target.metricId !== null && !metricIds.has(target.metricId))) {
                throw new RangeError("Invalid metric reference");
            }
            return {
                ...goal,
                dimensionName: goal.dimensionId === null ? null : dimensions.get(goal.dimensionId)!.name,
                parentTitle: goal.parentId === null ? null : titles.get(goal.parentId)!,
                labels: [...new Set(goal.labelIds)].map(id => labels.get(id)!),
            };
        });
    }

    private publish(spaceId: number, snapshots: GoalSnapshot[], fields: Record<string, FieldAssignment[]>) {
        const previous = this.group(this.readPublished(spaceId));
        const next = this.group(snapshots);
        const previousFields = this.collectionFields(spaceId);
        const keys = new Set([...previous.keys(), ...next.keys(), ...Object.keys(previousFields), ...Object.keys(fields)]);
        for (const key of keys) {
            const oldGoals = (previous.get(key) ?? []).sort((a, b) => a.id - b.id);
            const newGoals = (next.get(key) ?? []).sort((a, b) => a.id - b.id);
            if (StructuredValue.equals(oldGoals, newGoals) && StructuredValue.equals(previousFields[key] ?? [], fields[key] ?? [])) {
                continue;
            }

            const setId = this.sql.exec<{ id: number }>("INSERT INTO planning_set(space_id,set_key) VALUES (?,?) ON CONFLICT(space_id,set_key) DO UPDATE SET set_key=excluded.set_key RETURNING id", spaceId, key).one().id;
            const version = this.sql.exec<{ version: number }>("SELECT COALESCE(MAX(version),0)+1 AS version FROM plan_version WHERE planning_set_id=?", setId).one().version;
            const versionId = this.sql.exec<{ id: number }>("INSERT INTO plan_version(planning_set_id,version,created_at) VALUES (?,?,?) RETURNING id", setId, version, new Date().toISOString()).one().id;
            this.customFields.replace(AssignmentScope.Version, versionId, fields[key] ?? []);
            for (const goal of newGoals) {
                this.insertState(goal, versionId, null);
            }
        }
    }

    save(spaceId: number, input: DraftInput, publish: boolean, restoration?: VersionSnapshot) {
        return this.storage.transactionSync(() => {
            this.requireSpace(spaceId);
            const draft = this.getDraft(spaceId);
            if (draft.revision !== input.revision) {
                throw new RangeError("Planning revision changed; reload before saving");
            }

            const previous = this.read(spaceId);
            const definitions = this.customFields.list();
            const fields = input.collectionFields ?? previous.collectionFields;
            for (const goal of input.goals) {
                const prior = previous.goals.find(item => item.id === goal.id)?.customFields ?? [];
                const historical = restoration?.goals.find(item => item.id === goal.id)?.customFields ?? [];
                CustomFieldValidation.validate(goal.customFields ?? [], definitions, [...prior, ...historical]);
            }
            for (const [key, assignments] of Object.entries(fields)) {
                const historical = restoration?.version.setKey === key ? restoration.customFields : [];
                CustomFieldValidation.validate(assignments, definitions, [...(previous.collectionFields[key] ?? []), ...historical]);
            }

            const snapshots = this.snapshot(spaceId, input.goals.map(goal => ({ ...goalSchema.parse(goal), customFields: goal.customFields ?? [] })));
            this.sql.exec("DELETE FROM objective_state WHERE planning_draft_id=?", draft.id);
            this.customFields.replace(AssignmentScope.Draft, draft.id, []);
            if (publish) {
                this.publish(spaceId, snapshots, fields);
            } else {
                for (const [key, assignments] of Object.entries(fields)) {
                    this.customFields.replace(AssignmentScope.Draft, draft.id, assignments, key);
                }
                for (const goal of snapshots) {
                    this.insertState(goal, null, draft.id);
                }
            }

            this.sql.exec("UPDATE planning_draft SET revision=revision+1,active=? WHERE id=?", Number(!publish), draft.id);
            return this.read(spaceId);
        });
    }
}
