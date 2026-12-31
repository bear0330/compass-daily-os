import type { Bottleneck, BottleneckContent } from "../shared/BottleneckContracts.ts";
import { ConcurrentMerge, type KnownVersions } from "./ConcurrentMerge.ts";

/** A bottleneck while it is being written; its texts may still be empty. */
export class BottleneckDraft {
    static readonly empty: BottleneckContent = { content: "", evidence: "", nextAction: "", change: null };

    static of(bottleneck: Bottleneck | undefined): BottleneckContent {
        if (!bottleneck) {
            return this.empty;
        }

        const { content, evidence, nextAction, change } = bottleneck;
        return { content, evidence, nextAction, change };
    }

    static merge(known: KnownVersions<BottleneckContent>, local: BottleneckContent, latest: BottleneckContent) {
        const { value, combined } = ConcurrentMerge.texts(["content", "evidence", "nextAction"], known, local, latest);
        const change = ConcurrentMerge.prefersLocal({ base: known.base.change, attempted: known.attempted?.change }, local.change, latest.change) ? local.change : latest.change;

        return { value: { ...value, change }, combined };
    }
}
