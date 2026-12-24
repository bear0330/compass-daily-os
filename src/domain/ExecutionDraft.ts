import type { ExecutionInput, ExecutionUpdate } from "../shared/ExecutionContracts.ts";
import { ConcurrentMerge, type KnownVersions } from "./ConcurrentMerge.ts";

type EditableField = keyof ExecutionUpdate["changes"];

/** An edited execution record, reduced to what its editor actually changed. */
export class ExecutionDraft {
    private static readonly fields: EditableField[] = ["title", "content", "completion", "effortMinutes", "objectiveIds", "labelIds", "measurements", "compassItemIds"];

    static changes(base: ExecutionInput, value: ExecutionInput): ExecutionUpdate["changes"] {
        const changed = this.fields.filter(field => JSON.stringify(base[field]) !== JSON.stringify(value[field]));
        return Object.fromEntries(changed.map(field => [field, value[field]]));
    }

    static merge(known: KnownVersions<ExecutionInput>, local: ExecutionInput, latest: ExecutionInput) {
        const { base, attempted } = known;
        const content = ConcurrentMerge.text({ base: base.content, attempted: attempted?.content }, local.content, latest.content);
        const value: ExecutionInput = {
            ...latest, ...this.changes(base, local),
            content: content.text,
            objectiveIds: ConcurrentMerge.list(base.objectiveIds, local.objectiveIds, latest.objectiveIds),
            labelIds: ConcurrentMerge.list(base.labelIds ?? [], local.labelIds ?? [], latest.labelIds ?? []),
            compassItemIds: ConcurrentMerge.list(base.compassItemIds, local.compassItemIds, latest.compassItemIds),
        };

        return { value, combined: content.combined ? ["content" as const] : [] };
    }
}
