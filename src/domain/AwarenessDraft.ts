import type { AwarenessContent, AwarenessNote } from "../shared/AwarenessContracts.ts";
import { ConcurrentMerge, type KnownVersions } from "./ConcurrentMerge.ts";

export type AwarenessTextField = "positive" | "negative" | "todo" | "nextTime";

/** One awareness note as edited. */
export class AwarenessDraft {
    private static readonly textFields: AwarenessTextField[] = ["positive", "negative", "todo", "nextTime"];
    private static readonly choiceFields = ["minuteOfDay", "themeId", "todoDone", "isBest", "isImprovement"] as const;

    static empty(minuteOfDay: number): AwarenessContent {
        return { minuteOfDay, themeId: null, positive: "", negative: "", todo: "", todoDone: false, isBest: false, isImprovement: false, nextTime: "" };
    }

    static of({ id: _id, action: _action, ...content }: AwarenessNote): AwarenessContent {
        return content;
    }

    static merge(known: KnownVersions<AwarenessContent>, local: AwarenessContent, latest: AwarenessContent) {
        const { value, combined } = ConcurrentMerge.texts(this.textFields, known, local, latest);
        const choices = this.choiceFields.map(field => {
            const preferred = ConcurrentMerge.prefersLocal({ base: known.base[field], attempted: known.attempted?.[field] }, local[field], latest[field]) ? local : latest;

            return [field, preferred[field]];
        });

        return { value: { ...value, ...Object.fromEntries(choices) } as AwarenessContent, combined };
    }
}
