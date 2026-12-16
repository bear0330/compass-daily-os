import { dateSchema } from "../shared/Contracts.ts";
import { personalDailyUpdateSchema } from "../shared/PersonalDailyContracts.ts";
import { PersonalDailyRepository } from "../infrastructure/PersonalDailyRepository.ts";

export class PersonalDailyService {
    constructor(private readonly repository: PersonalDailyRepository) {}

    read(date: string) {
        return this.repository.read(dateSchema.parse(date));
    }

    list(from: string, to: string, limit: number) {
        return this.repository.list(dateSchema.parse(from), dateSchema.parse(to), limit);
    }

    save(date: string, input: unknown) {
        return this.repository.save(dateSchema.parse(date), personalDailyUpdateSchema.parse(input));
    }
}
