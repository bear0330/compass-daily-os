import type { KnownVersions } from "../domain/ConcurrentMerge.ts";
import { HTTPError } from "./HTTPClient.ts";

/** An open edit: what it started from, what may already have been sent, and its current value. */
export type Draft<T> = KnownVersions<T> & { value: T };
/** Either the saved result, or a draft whose listed places hold two versions for the owner to tidy. */
type SaveResult<S, T, F> = { saved: S } | { draft: Draft<T>; combined: F[] };

type SaveOperations<S, T, F> = {
    send: (draft: Draft<T>) => Promise<S>;
    readLatest: () => Promise<T>;
    merge: (known: KnownVersions<T>, local: T, latest: T) => { value: T; combined: F[] };
};

/** Saves an edit; when someone else saved first, the edit moves onto the latest version and is sent again. */
export class DraftSaver {
    private static readonly attempts = 3;

    static async save<S, T, F>(initial: Draft<T>, { send, readLatest, merge }: SaveOperations<S, T, F>): Promise<SaveResult<S, T, F>> {
        let draft = initial;
        for (let attempt = 1; ; attempt += 1) {
            try {
                return { saved: await send(draft) };
            } catch (reason) {
                if (!HTTPError.isConflict(reason) || attempt === DraftSaver.attempts) {
                    throw reason;
                }
            }

            const latest = await readLatest();
            const { value, combined } = merge(draft, draft.value, latest);
            draft = { base: latest, value };

            if (combined.length) {
                return { draft, combined };
            }
        }
    }
}
