import type { AwarenessContent, AwarenessNote } from "../shared/AwarenessContracts.ts";

export type AwarenessPick = "isBest" | "isImprovement";

/** The few moments the owner picks at the end of a day. */
export class AwarenessPicks {
    static readonly limit = 3;
    static readonly sides = { isBest: "positive", isImprovement: "negative" } as const;

    static picked(notes: AwarenessNote[], pick: AwarenessPick) {
        return notes.filter(note => note[pick]);
    }

    static isFull(notes: AwarenessNote[], pick: AwarenessPick) {
        return this.picked(notes, pick).length >= this.limit;
    }

    /** Notes whose text can be picked. */
    static candidates(notes: AwarenessNote[], pick: AwarenessPick) {
        return notes.filter(note => note[this.sides[pick]].trim());
    }

    /** A side without text cannot stay picked. */
    static settle(value: AwarenessContent): AwarenessContent {
        return { ...value, isBest: value.isBest && !!value.positive.trim(), isImprovement: value.isImprovement && !!value.negative.trim() };
    }

    /** Adds the best moments that the success journal does not mention yet. */
    static addBestToJournal(journal: string, notes: AwarenessNote[]) {
        const missing = this.picked(notes, "isBest").map(note => note.positive.trim()).filter(text => !journal.includes(text));

        return missing.length ? [journal.trimEnd(), ...missing].filter(Boolean).join("\n") : journal;
    }
}
