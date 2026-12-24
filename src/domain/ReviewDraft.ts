import type { ReviewNote, ReviewText } from "../shared/ReviewContracts.ts";
import { ConcurrentMerge, type KnownVersions } from "./ConcurrentMerge.ts";

/** The two texts an owner writes about one period. */
export class ReviewDraft {
    static of(note: ReviewNote | null): ReviewText {
        return { reflection: note?.reflection ?? "", improvement: note?.improvement ?? "" };
    }

    static merge(known: KnownVersions<ReviewText>, local: ReviewText, latest: ReviewText) {
        return ConcurrentMerge.texts(["reflection", "improvement"], known, local, latest);
    }
}
