import { dateSchema } from "../shared/Contracts.ts";
import { timeBlockInputSchema, timePlanUpdateSchema, personalTimeBlockInputSchema } from "../shared/TimeBlockContracts.ts";
import { TimeBlockRepository } from "../infrastructure/TimeBlockRepository.ts";

export class TimeBlockService {
    constructor(private readonly repository: TimeBlockRepository) {}

    list(spaceId: number, from: string, to = from) {
        return this.repository.list(spaceId, dateSchema.parse(from), dateSchema.parse(to));
    }

    listPersonal(date: string) {
        const day = dateSchema.parse(date);
        return this.repository.listPersonal(day, day);
    }

    savePersonal(date: string, input: unknown, id?: number) {
        return this.repository.savePersonal(dateSchema.parse(date), personalTimeBlockInputSchema.parse(input), id);
    }

    removePersonal(date: string, id: number) {
        return this.repository.removePersonal(dateSchema.parse(date), id);
    }

    save(spaceId: number, date: string, input: unknown, id?: number) {
        return this.repository.save(spaceId, dateSchema.parse(date), timeBlockInputSchema.parse(input), id);
    }

    updatePlan(spaceId: number, date: string, input: unknown) {
        return this.repository.updatePlan(spaceId, dateSchema.parse(date), timePlanUpdateSchema.parse(input));
    }

    remove(spaceId: number, date: string, id: number) {
        return this.repository.remove(spaceId, dateSchema.parse(date), id);
    }
}
