import { draftSchema, spaceInputSchema, dimensionInputSchema, labelInputSchema, type DraftInput, type GoalSnapshot, type PlanningState, type Space, type Dimension, type Label } from "../shared/PlanningContracts.ts";
import { PlanningCalendar } from "../domain/PlanningCalendar.ts";

export interface PlanningRepository {
    listSpaces(): Space[];
    createSpace(value: { name: string; sourceDimensionId: number | null }): Space;
    createDimension(spaceId: number, name: string): Dimension;
    updateDimension(spaceId: number, id: number, name: string): Dimension;
    createLabel(spaceId: number, value: { name: string; color: string }): Label;
    updateLabel(spaceId: number, id: number, value: { name: string; color: string }): Label;
    allocateGoal(spaceId: number): number;
    read(spaceId: number, draft?: boolean): PlanningState;
    save(spaceId: number, input: DraftInput, publish: boolean): PlanningState;
    readVersion(spaceId: number, versionId: number): GoalSnapshot[];
}

export class PlanningService {
    constructor(private readonly repository: PlanningRepository) {}

    listSpaces() {
        return this.repository.listSpaces();
    }

    createSpace(input: unknown) {
        return this.repository.createSpace(spaceInputSchema.parse(input));
    }

    createDimension(spaceId: number, input: unknown) {
        return this.repository.createDimension(spaceId, dimensionInputSchema.parse(input).name);
    }

    updateDimension(spaceId: number, id: number, input: unknown) {
        return this.repository.updateDimension(spaceId, id, dimensionInputSchema.parse(input).name);
    }

    createLabel(spaceId: number, input: unknown) {
        return this.repository.createLabel(spaceId, labelInputSchema.parse(input));
    }

    updateLabel(spaceId: number, id: number, input: unknown) {
        return this.repository.updateLabel(spaceId, id, labelInputSchema.parse(input));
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

    save(spaceId: number, value: unknown, publish: boolean) {
        const input = draftSchema.parse(value);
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

        return this.repository.save(spaceId, input, publish);
    }
}
