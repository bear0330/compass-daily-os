import { Phase, type DailyEntry as DailyEntryData } from "../shared/Contracts.ts";

export class DailyEntry {
    static createEmpty(date: string): DailyEntryData {
        return {
            id: null, date, journal: "", goal: "", weather: "", mood: "",
            water: 0, exercise: false, success: "", points: null, reflections: [],
            pdca: [Phase.Plan, Phase.Do, Phase.Check, Phase.Act].map(phase => ({ phase, content: "" })),
        };
    }
}
