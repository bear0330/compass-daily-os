import { ActionDetails } from "../domain/ActionDetails.ts";
import { ExecutionDraft } from "../domain/ExecutionDraft.ts";
import type { ActionDetailsInput } from "../shared/ActionContracts.ts";
import type { ExecutionInput } from "../shared/ExecutionContracts.ts";
import { DraftSaver, type Draft } from "./DraftSaver.ts";
import type { HTTPClient } from "./HTTPClient.ts";

/** Saves edits to one execution record. */
export class RecordSaver {
    constructor(private readonly client: HTTPClient, private readonly spaceId: number, private readonly date: string, private readonly id: number) {}

    saveDetails(draft: Draft<ActionDetailsInput>) {
        return DraftSaver.save(draft, {
            send: ({ base, value }) => this.client.saveActionWork(this.spaceId, this.id, { expected: base, value }),
            readLatest: async () => ActionDetails.of(await this.readLatest()),
            merge: (known, local, latest) => ActionDetails.merge(known, local, latest),
        });
    }

    saveRecord(draft: Draft<ExecutionInput>) {
        return DraftSaver.save(draft, {
            send: ({ base, value }) => {
                const changes = ExecutionDraft.changes(base, value);

                return Object.keys(changes).length ? this.client.updateExecution(this.spaceId, this.id, { expected: base, changes }) : this.readLatest();
            },
            readLatest: () => this.readLatest(),
            merge: (known, local, latest) => ExecutionDraft.merge(known, local, latest),
        });
    }

    private async readLatest() {
        const record = (await this.client.listExecutions(this.spaceId, this.date, this.date)).find(item => item.id === this.id);
        if (!record) {
            throw new Error("Execution record no longer exists");
        }

        return record;
    }
}
