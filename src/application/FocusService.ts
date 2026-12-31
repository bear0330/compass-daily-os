import { focusSchema, checkInSchema, type FocusInput, type CheckInInput, type Focus, type CheckIn, type DailyFocusState } from "../shared/PlanningContracts.ts";
import { bottleneckMarkSchema, type BottleneckMark, type FocusDay } from "../shared/BottleneckContracts.ts";
import { BusinessDate } from "../domain/BusinessDate.ts";
import { dateSchema } from "../shared/Contracts.ts";
import { checkpointScheduleSchema, type CheckpointScheduleInput, resumeInputSchema, workStateInputSchema, type ResumeInput, type ResumePoint, type Checkpoint, type WorkStateInput, type WorkState } from "../shared/FocusContracts.ts";

export interface FocusRepository {
    read(spaceId: number, date: string): DailyFocusState;
    save(spaceId: number, date: string, input: FocusInput): Focus;
    clear(spaceId: number, date: string, focusId: number): { id: number };
    resolvePersonal(date: string, focusId: number, expectedIds: number[]): { id: number };
    markBottleneck(spaceId: number, date: string, input: BottleneckMark): Focus;
    listDays(spaceId: number, from: string, to: string): FocusDay[];
    checkIn(spaceId: number, input: CheckInInput): CheckIn;
    scheduleCheckpoint(spaceId: number, date: string, input: CheckpointScheduleInput, assistantTokenId: number | null): Checkpoint;
    listCheckpoints(spaceId: number, from: string, to: string): Checkpoint[];
    listWorkStates(spaceId: number, objectiveId?: number): WorkState[];
    saveWorkState(spaceId: number, objectiveId: number, value: WorkStateInput): WorkState;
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

    resolvePersonal(date: string, focusId: number, expectedIds: number[]) {
        return this.repository.resolvePersonal(dateSchema.parse(date), focusId, expectedIds);
    }

    clear(spaceId: number, date: string, focusId: number) {
        return this.repository.clear(spaceId, dateSchema.parse(date), focusId);
    }

    markBottleneck(spaceId: number, date: string, input: unknown) {
        return this.repository.markBottleneck(spaceId, dateSchema.parse(date), bottleneckMarkSchema.parse(input));
    }

    listDays(spaceId: number, from: string, to: string) {
        return this.repository.listDays(spaceId, dateSchema.parse(from), dateSchema.parse(to));
    }

    checkIn(spaceId: number, input: unknown) {
        return this.repository.checkIn(spaceId, checkInSchema.parse(input));
    }

    scheduleCheckpoint(spaceId: number, date: string, value: unknown, assistantTokenId: number | null) {
        const businessDate = dateSchema.parse(date);
        const input = checkpointScheduleSchema.parse(value);

        const now = new Date();
        if (businessDate < BusinessDate.today(now) || Date.parse(input.dueAt) <= now.getTime()) {
            throw new RangeError("Schedule a future checkpoint for a current or future business date");
        }

        return this.repository.scheduleCheckpoint(spaceId, businessDate, input, assistantTokenId);
    }

    listCheckpoints(spaceId: number, from: string, to: string) {
        return this.repository.listCheckpoints(spaceId, dateSchema.parse(from), dateSchema.parse(to));
    }

    listWorkStates(spaceId: number, objectiveId?: number) {
        return this.repository.listWorkStates(spaceId, objectiveId);
    }

    saveWorkState(spaceId: number, objectiveId: number, input: unknown) {
        return this.repository.saveWorkState(spaceId, objectiveId, workStateInputSchema.parse(input));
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
