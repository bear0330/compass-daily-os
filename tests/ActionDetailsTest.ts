import test from "node:test";
import assert from "node:assert/strict";
import { ActionDetails } from "../src/domain/ActionDetails.ts";
import { ConcurrentMerge } from "../src/domain/ConcurrentMerge.ts";
import { ExecutionDraft } from "../src/domain/ExecutionDraft.ts";
import { WorkStatus } from "../src/shared/FocusContracts.ts";

const base = { ...ActionDetails.of(), content: "Original", labelIds: [1, 2] };

test("Labels added and removed on both sides are combined", () => {
    const { value, combined } = ActionDetails.merge({ base }, { ...base, labelIds: [2, 3] }, { ...base, labelIds: [1, 2, 4] });

    assert.deepEqual(value.labelIds, [2, 4, 3]);
    assert.deepEqual(combined, []);
});

test("The owner's status and the assistant's progress note are both kept", () => {
    const { value } = ActionDetails.merge({ base }, { ...base, status: WorkStatus.Paused }, { ...base, note: "Waiting for the client" });

    assert.deepEqual(value, { ...base, status: WorkStatus.Paused, note: "Waiting for the client" });
});

test("Only fields with two different texts ask for tidying", () => {
    const { value, combined } = ActionDetails.merge({ base }, { ...base, content: "Owner", nextAction: "Call" }, { ...base, content: "Assistant" });

    assert.equal(value.content, "Assistant" + ConcurrentMerge.divider + "Owner");
    assert.equal(value.nextAction, "Call");
    assert.deepEqual(combined, ["content"]);
});

test("Editing one value of a record sends only that value", () => {
    const record = { date: "2026-12-24", title: "Task", content: "Note", completion: null, objectiveIds: [], labelIds: [1], measurements: [], compassItemIds: [1] };

    assert.deepEqual(ExecutionDraft.changes(record, { ...record, effortMinutes: 45 }), { effortMinutes: 45 });
});
