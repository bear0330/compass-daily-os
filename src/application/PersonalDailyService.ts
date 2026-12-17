import { dateSchema } from "../shared/Contracts.ts";
import { personalDailyUpdateSchema, personalPDCAUpdateSchema } from "../shared/PersonalDailyContracts.ts";
import { PersonalDailyRepository } from "../infrastructure/PersonalDailyRepository.ts";

export class PersonalDailyService {
    constructor(private readonly repository: PersonalDailyRepository) {}

    read(date: string) {
        return this.repository.read(dateSchema.parse(date));
    }

    list(from: string, to: string, limit: number) {
        return this.repository.list(dateSchema.parse(from), dateSchema.parse(to), limit);
    }

    updatePDCA(date: string, input: unknown) {
        const update = personalPDCAUpdateSchema.parse(input);
        const current = this.read(date);

        const changes = new Map(update.changes.map(item => [item.phase, item]));
        const pdca = current.value.pdca.map(item => changes.get(item.phase) ?? item);

        const saved = this.save(date, { expectedRevision: update.expectedRevision, value: { ...current.value, pdca }, resolveMigration: false });

        return { date: saved.date, revision: saved.revision, pdca: saved.value.pdca };
    }

    save(date: string, input: unknown) {
        return this.repository.save(dateSchema.parse(date), personalDailyUpdateSchema.parse(input));
    }
}
