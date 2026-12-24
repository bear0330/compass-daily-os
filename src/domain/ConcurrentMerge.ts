/** Versions of one value this editor has already seen (base) or sent without receiving an answer (attempted). */
export type KnownVersions<T> = { base: T; attempted?: T };

/** Reapplies one editor's change to the latest saved value; text from either side is never discarded. */
export class ConcurrentMerge {
    static readonly divider = "\n\n──── 以下是這個視窗輸入的內容 ────\n\n";

    static text(known: KnownVersions<string>, local: string, latest: string): { text: string; combined: boolean } {
        if (latest === known.base || latest === known.attempted) {
            return { text: local, combined: false };
        }
        if (local === known.base) {
            return { text: latest, combined: false };
        }

        if (local.includes(latest)) {
            return { text: local, combined: false };
        }
        if (latest.includes(local)) {
            return { text: latest, combined: false };
        }

        return { text: latest + this.divider + local, combined: true };
    }

    /** Applies the additions and removals made in one list to the latest list. */
    static list(base: number[], local: number[], latest: number[]) {
        const added = local.filter(id => !base.includes(id) && !latest.includes(id));
        const removed = new Set(base.filter(id => !local.includes(id)));

        return [...latest.filter(id => !removed.has(id)), ...added];
    }
}
