import { DailyEntry } from "../domain/DailyEntry.ts";
import { compassSchema, dailySchema, dateSchema, type Compass, type CompassInput, type DailyInput, type DailyEntry as DailyEntryData } from "../shared/Contracts.ts";

export interface WorkspaceRepository {
    listCompasses(spaceId: number): Compass[];
    updateCompass(spaceId: number, id: number, value: CompassInput): Compass;
    readDaily(spaceId: number, date: string): DailyEntryData | undefined;
    saveDaily(spaceId: number, date: string, value: DailyInput): DailyEntryData;
    listDaily(spaceId: number, from: string, to: string, limit: number): { id: number; date: string }[];
}

export class WorkspaceService {
    constructor(private readonly repository: WorkspaceRepository) {}

    listCompasses(spaceId: number) {
        return this.repository.listCompasses(spaceId);
    }

    updateCompass(spaceId: number, id: number, value: unknown) {
        return this.repository.updateCompass(spaceId, id, compassSchema.parse(value));
    }

    readDaily(spaceId: number, date: string) {
        const validDate = dateSchema.parse(date);
        return this.repository.readDaily(spaceId, validDate) ?? DailyEntry.createEmpty(validDate);
    }

    saveDaily(spaceId: number, date: string, value: unknown) {
        return this.repository.saveDaily(spaceId, dateSchema.parse(date), dailySchema.parse(value));
    }

    listDaily(spaceId: number, from: string, to: string, limit: number) {
        return this.repository.listDaily(spaceId, dateSchema.parse(from), dateSchema.parse(to), limit);
    }
}
