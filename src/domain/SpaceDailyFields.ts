import { spaceDailyValueSchema, type SpaceDailyValue } from "../shared/PersonalDailyContracts.ts";

export class SpaceDailyFields {
    static normalize(value: unknown): SpaceDailyValue {
        const parsed = spaceDailyValueSchema.parse(value);
        return { ...parsed, reflections: [...parsed.reflections].sort((left, right) => left.itemId - right.itemId) };
    }

    static equal(left: SpaceDailyValue, right: SpaceDailyValue) {
        return JSON.stringify(this.normalize(left)) === JSON.stringify(this.normalize(right));
    }
}
