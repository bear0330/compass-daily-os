import { focusSchema, checkInSchema, type FocusInput, type CheckInInput, type Focus, type CheckIn } from "../shared/PlanningContracts.ts";
import { dateSchema } from "../shared/Contracts.ts";

export interface FocusRepository {
    read(spaceId: number, date: string): { focus: Focus | null; checkIns: CheckIn[] };
    save(spaceId: number, date: string, input: FocusInput): Focus;
    checkIn(spaceId: number, input: CheckInInput): CheckIn;
}

export class FocusService {
    constructor(private readonly repository: FocusRepository) {}

    read(spaceId: number, date: string) {
        return this.repository.read(spaceId, dateSchema.parse(date));
    }

    save(spaceId: number, date: string, input: unknown) {
        return this.repository.save(spaceId, dateSchema.parse(date), focusSchema.parse(input));
    }

    checkIn(spaceId: number, input: unknown) {
        return this.repository.checkIn(spaceId, checkInSchema.parse(input));
    }
}
