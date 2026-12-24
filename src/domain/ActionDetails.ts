import type { ActionDetailsInput } from "../shared/ActionContracts.ts";
import { Completion, type ExecutionRecord } from "../shared/ExecutionContracts.ts";
import { WorkStatus } from "../shared/FocusContracts.ts";
import { ConcurrentMerge, type KnownVersions } from "./ConcurrentMerge.ts";

type TextField = "content" | "note" | "nextAction" | "reference";

/** The note, labels and work status that are edited together for one action. */
export class ActionDetails {
    private static readonly textFields: TextField[] = ["content", "note", "nextAction", "reference"];

    static of(record?: Pick<ExecutionRecord, "content" | "labelIds" | "completion" | "work">): ActionDetailsInput {
        return {
            status: record?.completion === Completion.Done ? WorkStatus.Completed : record?.work?.status ?? WorkStatus.Ready,
            note: record?.work?.note ?? "", nextAction: record?.work?.nextAction ?? "", reference: record?.work?.reference ?? "",
            content: record?.content ?? "", labelIds: record?.labelIds ?? [],
        };
    }

    static equal(left: ActionDetailsInput, right: ActionDetailsInput) {
        return left.status === right.status && this.textFields.every(field => left[field] === right[field]) &&
            left.labelIds.length === right.labelIds.length && left.labelIds.every(id => right.labelIds.includes(id));
    }

    static merge(known: KnownVersions<ActionDetailsInput>, local: ActionDetailsInput, latest: ActionDetailsInput) {
        const value = {
            ...latest,
            status: local.status === known.base.status ? latest.status : local.status,
            labelIds: ConcurrentMerge.list(known.base.labelIds, local.labelIds, latest.labelIds),
        };

        const combined = this.textFields.filter(field => {
            const result = ConcurrentMerge.text({ base: known.base[field], attempted: known.attempted?.[field] }, local[field], latest[field]);
            value[field] = result.text;

            return result.combined;
        });

        return { value, combined };
    }
}
