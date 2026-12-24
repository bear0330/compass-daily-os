import { StructuredValue } from "../shared/StructuredValue.ts";

/** Versions of one value this editor has already seen (base) or sent without receiving an answer (attempted). */
export type KnownVersions<T> = { base: T; attempted?: T };

type ItemRules<T> = {
    id: (item: T) => number;
    merge: (known: KnownVersions<T>, local: T, latest: T) => T;
};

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

    /** Merges the named text fields; every other field keeps its latest value. */
    static texts<K extends string, T extends Record<K, string>>(fields: readonly K[], known: KnownVersions<T>, local: T, latest: T) {
        const results = fields.map(field => ({ field, ...this.text({ base: known.base[field], attempted: known.attempted?.[field] }, local[field], latest[field]) }));

        return {
            value: { ...latest, ...Object.fromEntries(results.map(({ field, text }) => [field, text])) } as T,
            combined: results.filter(result => result.combined).map(result => result.field),
        };
    }

    /** For a value that cannot hold both versions: whether this editor changed it, so its version wins. */
    static prefersLocal<T>(known: KnownVersions<T>, local: T, latest: T) {
        const changed = !StructuredValue.equals(local, known.base);
        const answersAttempt = known.attempted !== undefined && StructuredValue.equals(latest, known.attempted);

        return changed || answersAttempt;
    }

    /** Applies the additions and removals made in one list to the latest list. */
    static list(base: number[], local: number[], latest: number[]) {
        const added = local.filter(id => !base.includes(id) && !latest.includes(id));
        const removed = new Set(base.filter(id => !local.includes(id)));

        return [...latest.filter(id => !removed.has(id)), ...added];
    }

    /** Merges items one by one; an item removed on one side but edited on the other is kept. */
    static items<T>(known: KnownVersions<T[]>, local: T[], latest: T[], { id, merge }: ItemRules<T>): T[] {
        const index = (items: T[] = []) => new Map(items.map(item => [id(item), item]));
        const [bases, attempts, locals, latests] = [known.base, known.attempted, local, latest].map(index);

        return [...new Set([...latests.keys(), ...locals.keys()])].flatMap(key => {
            const base = bases.get(key) ?? attempts.get(key);
            const localItem = locals.get(key);
            const latestItem = latests.get(key);

            if (localItem === undefined) {
                return base === undefined ? [latestItem!] : [];
            }
            if (latestItem === undefined) {
                return StructuredValue.equals(localItem, base) ? [] : [localItem];
            }

            return [merge({ base: base ?? latestItem, attempted: attempts.get(key) }, localItem, latestItem)];
        });
    }
}
