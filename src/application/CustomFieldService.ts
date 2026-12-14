import { assignmentsSchema, fieldInputSchema, fieldSetInputSchema } from "../shared/CustomFieldContracts.ts";
import { CustomFieldValidation } from "../domain/CustomFieldValidation.ts";
import { AssignmentScope, CustomFieldRepository } from "../infrastructure/CustomFieldRepository.ts";

export class CustomFieldService {
    constructor(private readonly repository: CustomFieldRepository) {}

    list() {
        return this.repository.list();
    }

    saveSet(input: unknown, id?: number) {
        return this.repository.saveSet(fieldSetInputSchema.parse(input), id);
    }

    saveField(setId: number, input: unknown, id?: number) {
        return this.repository.saveField(setId, fieldInputSchema.parse(input), id);
    }

    archiveSet(id: number) {
        this.repository.archiveSet(id);
        return { id };
    }

    archiveField(setId: number, id: number) {
        this.repository.archiveField(setId, id);
        return { id };
    }

    readSpace(spaceId: number) {
        return this.repository.read(AssignmentScope.Space, spaceId);
    }

    saveSpace(spaceId: number, input: unknown) {
        const assignments = assignmentsSchema.parse(input);
        CustomFieldValidation.validate(assignments, this.list(), this.readSpace(spaceId));
        return this.repository.saveSpace(spaceId, assignments);
    }
}
