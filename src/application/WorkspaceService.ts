import { DailyEntry } from "../domain/DailyEntry.ts";
import { compassSchema, dailySchema, dateSchema, type Compass, type CompassInput, type DailyInput, type DailyEntry as DailyEntryData } from "../shared/Contracts.ts";

export interface WorkspaceRepository {
    listCompasses(): Compass[];
    updateCompass(id: number, value: CompassInput): Compass;
    readDaily(date: string): DailyEntryData | undefined;
    saveDaily(date: string, value: DailyInput): DailyEntryData;
    listDaily(from: string, to: string, limit: number): { id: number; date: string }[];
}

export class WorkspaceService {
    constructor(private readonly repository: WorkspaceRepository) {}

    listCompasses() {
        return this.repository.listCompasses();
    }

    updateCompass(id: number, value: unknown) {
        return this.repository.updateCompass(id, compassSchema.parse(value));
    }

    readDaily(date: string) {
        const validDate = dateSchema.parse(date);
        return this.repository.readDaily(validDate) ?? DailyEntry.createEmpty(validDate);
    }

    saveDaily(date: string, value: unknown) {
        return this.repository.saveDaily(dateSchema.parse(date), dailySchema.parse(value));
    }

    listDaily(from: string, to: string, limit: number) {
        return this.repository.listDaily(dateSchema.parse(from), dateSchema.parse(to), limit);
    }
}
