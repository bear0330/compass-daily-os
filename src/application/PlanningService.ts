import { GoalUpdateConflict } from "../domain/GoalUpdateConflict.ts";
import { GoalUpdateForbidden } from "../domain/GoalUpdateForbidden.ts";
import { goalUpdateSchema, quickGoalSchema, type QuickGoalInput, type GoalSnapshot } from "../shared/PlanningContracts.ts";
import { draftSchema, restorationSchema, spaceInputSchema, dimensionInputSchema, labelInputSchema, type DraftInput, type VersionSnapshot, type PlanningState, type Space, type Dimension, type Label, type LabelInput } from "../shared/PlanningContracts.ts";
import { horizonUpdateSchema, type Horizon, type HorizonInput } from "../shared/HorizonContracts.ts";
import { StructuredValue } from "../shared/StructuredValue.ts";
import { EditConflict } from "../domain/EditConflict.ts";
import { HorizonDraft } from "../domain/HorizonDraft.ts";
import { PlanningCalendar } from "../domain/PlanningCalendar.ts";

export interface PlanningRepository {
    listSpaces(): Space[];
    createSpace(value: { name: string; sourceDimensionId: number | null }): Space;
    renameSpace(spaceId: number, name: string): Space;
    createDimension(spaceId: number, name: string): Dimension;
    updateDimension(spaceId: number, id: number, name: string, position?: number): Dimension;
    archiveDimension(spaceId: number, id: number): void;
    createLabel(spaceId: number, value: LabelInput): Label;
    updateLabel(spaceId: number, id: number, value: LabelInput): Label;
    archiveLabel(spaceId: number, id: number): void;
    allocateGoal(spaceId: number): number;
    createDailyGoal(spaceId: number, input: QuickGoalInput): GoalSnapshot;
    read(spaceId: number, draft?: boolean): PlanningState;
    save(spaceId: number, input: DraftInput, publish: boolean, restoration?: VersionSnapshot): PlanningState;
    readVersion(spaceId: number, versionId: number): VersionSnapshot;
}

export interface HorizonRepository {
    read(spaceId: number): Horizon | null;
    save(spaceId: number, input: HorizonInput): Horizon;
}

export class PlanningService {
    constructor(private readonly repository: PlanningRepository, private readonly horizons: HorizonRepository) {}

    listSpaces() {
        return this.repository.listSpaces();
    }

    createSpace(input: unknown) {
        return this.repository.createSpace(spaceInputSchema.parse(input));
    }

    renameSpace(spaceId: number, input: unknown) {
        return this.repository.renameSpace(spaceId, spaceInputSchema.pick({ name: true }).parse(input).name);
    }

    createDimension(spaceId: number, input: unknown) {
        return this.repository.createDimension(spaceId, dimensionInputSchema.parse(input).name);
    }

    updateDimension(spaceId: number, id: number, input: unknown) {
        const value = dimensionInputSchema.parse(input);
        return this.repository.updateDimension(spaceId, id, value.name, value.position);
    }

    createLabel(spaceId: number, input: unknown) {
        return this.repository.createLabel(spaceId, labelInputSchema.parse(input));
    }

    updateLabel(spaceId: number, id: number, input: unknown) {
        return this.repository.updateLabel(spaceId, id, labelInputSchema.parse(input));
    }

    archiveDimension(spaceId: number, id: number) {
        this.repository.archiveDimension(spaceId, id);
        return { id };
    }

    archiveLabel(spaceId: number, id: number) {
        this.repository.archiveLabel(spaceId, id);
        return { id };
    }

    createDailyGoal(spaceId: number, input: unknown) {
        return this.repository.createDailyGoal(spaceId, quickGoalSchema.parse(input));
    }

    updateGoal(spaceId: number, objectiveId: number, value: unknown, allowCustomFields: boolean) {
        const input = goalUpdateSchema.parse(value);
        if (!allowCustomFields && input.changes.customFields !== undefined) {
            throw new GoalUpdateForbidden();
        }

        const state = this.repository.read(spaceId, false);
        if (state.revision !== input.expectedRevision || state.hasDraft) {
            throw new GoalUpdateConflict();
        }

        const current = state.goals.find(goal => goal.id === objectiveId);
        if (!current) {
            throw new RangeError("Published objective not found");
        }

        const updated = { ...current, ...input.changes };
        return this.save(spaceId, {
            revision: state.revision,
            goals: state.goals.map(goal => goal.id === objectiveId ? updated : goal),
            collectionFields: state.collectionFields,
        }, true);
    }

    readHorizon(spaceId: number) {
        return this.horizons.read(spaceId);
    }

    saveHorizon(spaceId: number, input: unknown) {
        const { expected, value } = horizonUpdateSchema.parse(input);
        if (!StructuredValue.equals(HorizonDraft.of(this.horizons.read(spaceId)), expected)) {
            throw new EditConflict("Seven-year horizon");
        }

        return this.horizons.save(spaceId, value);
    }

    allocateGoal(spaceId: number) {
        return { id: this.repository.allocateGoal(spaceId) };
    }

    read(spaceId: number, draft = true) {
        return this.repository.read(spaceId, draft);
    }

    readVersion(spaceId: number, versionId: number) {
        return this.repository.readVersion(spaceId, versionId);
    }

    private validate(input: DraftInput) {
        const goals = new Map(input.goals.map(goal => [goal.id, goal]));
        if (goals.size !== input.goals.length) {
            throw new RangeError("Duplicate objectives");
        }

        for (const goal of input.goals) {
            PlanningCalendar.setKey(goal);
            const seen = new Set([goal.id]);
            let parentId = goal.parentId;
            while (parentId !== null) {
                const parent = goals.get(parentId);
                if (!parent || seen.has(parentId)) {
                    throw new RangeError("Invalid objective hierarchy");
                }
                seen.add(parentId);
                parentId = parent.parentId;
            }
        }
    }

    save(spaceId: number, value: unknown, publish: boolean) {
        const input = draftSchema.parse(value);
        this.validate(input);
        return this.repository.save(spaceId, input, publish);
    }

    restore(spaceId: number, value: unknown) {
        const request = restorationSchema.parse(value);
        const current = this.repository.read(spaceId);
        const snapshot = this.repository.readVersion(spaceId, request.versionId);
        const restoredIds = new Set(snapshot.goals.map(goal => goal.id));
        const goals = current.goals.filter(goal => PlanningCalendar.setKey(goal) !== snapshot.version.setKey && !restoredIds.has(goal.id));
        const input = draftSchema.parse({ revision: request.revision, goals: [...goals, ...snapshot.goals], collectionFields: { ...current.collectionFields, [snapshot.version.setKey]: snapshot.customFields } });
        this.validate(input);
        return this.repository.save(spaceId, input, false, snapshot);
    }
}
