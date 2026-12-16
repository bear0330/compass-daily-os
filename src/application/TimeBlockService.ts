import { dateSchema } from "../shared/Contracts.ts";
import { timeBlockInputSchema, timePlanUpdateSchema, personalTimeBlockInputSchema, personalTimePlanUpdateSchema } from "../shared/TimeBlockContracts.ts";
import { PersonalTimeAccess } from "../domain/PersonalTimeAccess.ts";
import type { AccessTokenInfo } from "../shared/AccessContracts.ts";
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

    readPersonalPlan(date: string, token: AccessTokenInfo | null) {
        return new PersonalTimeAccess(token).project(this.listPersonal(date));
    }

    updatePersonalPlan(date: string, input: unknown, token: AccessTokenInfo | null) {
        return this.repository.updatePersonalPlan(dateSchema.parse(date), personalTimePlanUpdateSchema.parse(input), new PersonalTimeAccess(token));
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
