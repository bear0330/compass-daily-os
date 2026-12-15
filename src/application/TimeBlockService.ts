import { dateSchema } from "../shared/Contracts.ts";
import { timeBlockInputSchema } from "../shared/TimeBlockContracts.ts";
import { TimeBlockRepository } from "../infrastructure/TimeBlockRepository.ts";

export class TimeBlockService {
    constructor(private readonly repository: TimeBlockRepository) {}

    list(spaceId: number, from: string, to = from) {
        return this.repository.list(spaceId, dateSchema.parse(from), dateSchema.parse(to));
    }

    save(spaceId: number, date: string, input: unknown, id?: number) {
        return this.repository.save(spaceId, dateSchema.parse(date), timeBlockInputSchema.parse(input), id);
    }

    remove(spaceId: number, date: string, id: number) {
        return this.repository.remove(spaceId, dateSchema.parse(date), id);
    }
}
