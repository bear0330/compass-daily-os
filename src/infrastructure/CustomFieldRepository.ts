import type { CustomField, FieldAssignment, FieldInput, FieldSet, FieldSetInput, FieldValue } from "../shared/CustomFieldContracts.ts";

export enum AssignmentScope {
    Space = 1,
    Objective = 2,
    Version = 3,
    Draft = 4,
}

export class CustomFieldRepository {
    constructor(private readonly storage: DurableObjectStorage) {}

    private get sql() {
        return this.storage.sql;
    }

    private column(scope: AssignmentScope) {
        return {
            [AssignmentScope.Space]: "space_id",
            [AssignmentScope.Objective]: "objective_state_id",
            [AssignmentScope.Version]: "plan_version_id",
            [AssignmentScope.Draft]: "planning_draft_id",
        }[scope];
    }

    list(): FieldSet[] {
        return this.sql.exec<Omit<FieldSet, "fields">>("SELECT id,name,description FROM custom_field_set WHERE archived=0 ORDER BY id").toArray().map(set => ({
            ...set,
            fields: this.sql.exec<Omit<CustomField, "options"> & { options: string }>("SELECT id,title,description,type,options,position FROM custom_field WHERE custom_field_set_id=? AND archived=0 ORDER BY position,id", set.id).toArray().map(field => ({ ...field, options: JSON.parse(field.options) as string[] })),
        }));
    }

    saveSet(value: FieldSetInput, id?: number) {
        const row = id === undefined
            ? this.sql.exec<{ id: number }>("INSERT INTO custom_field_set(name,description) VALUES (?,?) RETURNING id", value.name, value.description).one()
            : this.sql.exec<{ id: number }>("UPDATE custom_field_set SET name=?,description=? WHERE id=? AND archived=0 RETURNING id", value.name, value.description, id).toArray()[0];
        if (!row) {
            throw new RangeError("Field set not found");
        }
        return this.list().find(set => set.id === row.id)!;
    }

    saveField(setId: number, value: FieldInput, id?: number) {
        if (!this.list().some(set => set.id === setId)) {
            throw new RangeError("Field set not found");
        }
        const args = [value.title, value.description, value.type, JSON.stringify(value.options), value.position];
        const row = id === undefined
            ? this.sql.exec<{ id: number }>("INSERT INTO custom_field(custom_field_set_id,title,description,type,options,position) VALUES (?,?,?,?,?,?) RETURNING id", setId, ...args).one()
            : this.sql.exec<{ id: number }>("UPDATE custom_field SET title=?,description=?,type=?,options=?,position=? WHERE id=? AND custom_field_set_id=? AND archived=0 RETURNING id", ...args, id, setId).toArray()[0];
        if (!row) {
            throw new RangeError("Custom field not found");
        }
        return this.list().find(set => set.id === setId)!;
    }

    archiveSet(id: number) {
        this.sql.exec("UPDATE custom_field_set SET archived=1 WHERE id=?", id);
    }

    archiveField(setId: number, id: number) {
        this.sql.exec("UPDATE custom_field SET archived=1 WHERE id=? AND custom_field_set_id=?", id, setId);
    }

    read(scope: AssignmentScope, id: number, setKey?: string): FieldAssignment[] {
        const rows = this.sql.exec<{ id: number; definition: string }>("SELECT id,definition FROM custom_field_assignment WHERE " + this.column(scope) + "=? AND (? IS NULL OR set_key=?) ORDER BY id", id, setKey ?? null, setKey ?? null).toArray();
        return rows.map(row => ({
            definition: JSON.parse(row.definition) as FieldSet,
            values: this.sql.exec<{ fieldId: number; value: string }>("SELECT custom_field_id AS fieldId,value FROM custom_field_value WHERE custom_field_assignment_id=? ORDER BY id", row.id).toArray().map(answer => ({ fieldId: answer.fieldId, value: JSON.parse(answer.value) as FieldValue })),
        }));
    }

    replace(scope: AssignmentScope, id: number, assignments: FieldAssignment[], setKey?: string) {
        const column = this.column(scope);
        this.sql.exec("DELETE FROM custom_field_assignment WHERE " + column + "=? AND (? IS NULL OR set_key=?)", id, setKey ?? null, setKey ?? null);
        for (const assignment of assignments) {
            const assignmentId = this.sql.exec<{ id: number }>("INSERT INTO custom_field_assignment(custom_field_set_id," + column + ",set_key,definition) VALUES (?,?,?,?) RETURNING id", assignment.definition.id, id, setKey ?? null, JSON.stringify(assignment.definition)).one().id;
            for (const answer of assignment.values) {
                this.sql.exec("INSERT INTO custom_field_value(custom_field_assignment_id,custom_field_id,value) VALUES (?,?,?)", assignmentId, answer.fieldId, JSON.stringify(answer.value));
            }
        }
    }

    saveSpace(spaceId: number, assignments: FieldAssignment[]) {
        return this.storage.transactionSync(() => {
            if (!this.sql.exec("SELECT id FROM space WHERE id=?", spaceId).toArray().length) {
                throw new RangeError("Space not found");
            }
            this.replace(AssignmentScope.Space, spaceId, assignments);
            return this.read(AssignmentScope.Space, spaceId);
        });
    }
}
