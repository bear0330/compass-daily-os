import { focusSchema, checkInSchema, type FocusInput, type CheckInInput, type Focus, type CheckIn } from "../shared/PlanningContracts.ts";
import { dateSchema } from "../shared/Contracts.ts";

import { resumeInputSchema, type ResumeInput, type ResumePoint, type Checkpoint } from "../shared/FocusContracts.ts";

export interface FocusRepository {
    read(spaceId: number, date: string): { focus: Focus | null; checkIns: CheckIn[] };
    save(spaceId: number, date: string, input: FocusInput): Focus;
    checkIn(spaceId: number, input: CheckInInput): CheckIn;
    listCheckpoints(spaceId: number, from: string, to: string): Checkpoint[];
    listResumePoints(spaceId: number): ResumePoint[];
    createResumePoint(spaceId: number, value: ResumeInput): ResumePoint;
    resume(spaceId: number, id: number): { id: number; resumedAt: string };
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
    listCheckpoints(spaceId: number, from: string, to: string) {
        return this.repository.listCheckpoints(spaceId, dateSchema.parse(from), dateSchema.parse(to));
    }

    listResumePoints(spaceId: number) {
        return this.repository.listResumePoints(spaceId);
    }

    createResumePoint(spaceId: number, input: unknown) {
        return this.repository.createResumePoint(spaceId, resumeInputSchema.parse(input));
    }

    resume(spaceId: number, id: number) {
        return this.repository.resume(spaceId, id);
    }
}
