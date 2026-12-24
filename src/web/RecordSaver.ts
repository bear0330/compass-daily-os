import type { KnownVersions } from "../domain/ConcurrentMerge.ts";
import { ActionDetails } from "../domain/ActionDetails.ts";
import { ExecutionDraft } from "../domain/ExecutionDraft.ts";
import type { ActionDetailsInput } from "../shared/ActionContracts.ts";
import type { ExecutionInput, ExecutionRecord } from "../shared/ExecutionContracts.ts";
import { HTTPClient, HTTPError } from "./HTTPClient.ts";

/** An open edit: what it started from, what may already have been sent, and its current value. */
export type RecordDraft<T> = KnownVersions<T> & { value: T };
/** Either the saved record, or a draft whose listed fields hold two texts for the owner to tidy. */
type SaveResult<T, F> = { saved: ExecutionRecord } | { draft: RecordDraft<T>; combined: F[] };

type Operations<T, F> = {
    send: (draft: RecordDraft<T>) => Promise<ExecutionRecord>;
    read: (latest: ExecutionRecord) => T;
    merge: (known: KnownVersions<T>, local: T, latest: T) => { value: T; combined: F[] };
};

/** Saves edits to one record; when someone else saved first, the edit moves onto the latest version and is sent again. */
export class RecordSaver {
    private static readonly attempts = 3;

    constructor(private readonly client: HTTPClient, private readonly spaceId: number, private readonly date: string, private readonly id: number) {}

    saveDetails(draft: RecordDraft<ActionDetailsInput>) {
        return this.save(draft, {
            send: ({ base, value }) => this.client.saveActionWork(this.spaceId, this.id, { expected: base, value }),
            read: latest => ActionDetails.of(latest),
            merge: (known, local, latest) => ActionDetails.merge(known, local, latest),
        });
    }

    saveRecord(draft: RecordDraft<ExecutionInput>) {
        return this.save(draft, {
            send: ({ base, value }) => {
                const changes = ExecutionDraft.changes(base, value);

                return Object.keys(changes).length ? this.client.updateExecution(this.spaceId, this.id, { expected: base, changes }) : this.readLatest();
            },
            read: latest => latest,
            merge: (known, local, latest) => ExecutionDraft.merge(known, local, latest),
        });
    }

    private async save<T, F>(initial: RecordDraft<T>, operations: Operations<T, F>): Promise<SaveResult<T, F>> {
        let draft = initial;
        for (let attempt = 1; ; attempt += 1) {
            try {
                return { saved: await operations.send(draft) };
            } catch (reason) {
                if (!(reason instanceof HTTPError && reason.status === 409) || attempt === RecordSaver.attempts) {
                    throw reason;
                }
            }

            const latest = operations.read(await this.readLatest());
            const { value, combined } = operations.merge(draft, draft.value, latest);
            draft = { base: latest, value };

            if (combined.length) {
                return { draft, combined };
            }
        }
    }

    private async readLatest() {
        const record = (await this.client.listExecutions(this.spaceId, this.date, this.date)).find(item => item.id === this.id);
        if (!record) {
            throw new Error("Execution record no longer exists");
        }

        return record;
    }
}
