import { DailyEntry } from "./DailyEntry.ts";
import { personalDailyValueSchema, type PersonalDailyField, type PersonalDailySource, type PersonalDailyValue } from "../shared/PersonalDailyContracts.ts";

export class PersonalDailyMerge {
    static empty(date: string) {
        return this.normalize(DailyEntry.createEmpty(date));
    }

    static normalize(value: unknown): PersonalDailyValue {
        const parsed = personalDailyValueSchema.parse(value);
        return { ...parsed, pdca: [...parsed.pdca].sort((left, right) => left.phase - right.phase) };
    }

    static merge(date: string, sources: PersonalDailySource[]) {
        const value = this.empty(date);
        const conflictFields: PersonalDailyField[] = [];

        for (const key of Object.keys(value) as PersonalDailyField[]) {
            this.mergeField(key, value, sources, conflictFields);
        }

        return { value, conflictFields };
    }

    private static mergeField<K extends PersonalDailyField>(key: K, value: PersonalDailyValue, sources: PersonalDailySource[], conflicts: PersonalDailyField[]) {
        const first = sources[0]?.value[key];
        if (first === undefined) {
            return;
        }

        if (sources.some(source => JSON.stringify(source.value[key]) !== JSON.stringify(first))) {
            conflicts.push(key);
            return;
        }

        value[key] = first;
    }
}
