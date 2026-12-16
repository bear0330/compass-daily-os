import test from "node:test";
import assert from "node:assert/strict";
import { AccessPolicy } from "../src/domain/AccessPolicy.ts";
import { AccessScope } from "../src/shared/AccessContracts.ts";
import { goalUpdateSchema } from "../src/shared/PlanningContracts.ts";

test("Objective updates require explicit planning write permission and the correct space", () => {
    const request = new Request("https://example.test/api/v1/spaces/1/objectives/2", { method: "PUT" });

    assert.equal(AccessPolicy.allows(request, 1, [AccessScope.Planning]), false);
    assert.equal(AccessPolicy.allows(request, 1, [AccessScope.UpdateGoal]), false);

    assert.equal(AccessPolicy.allows(request, 2, [AccessScope.Planning, AccessScope.UpdateGoal]), false);
    assert.equal(AccessPolicy.allows(request, 1, [AccessScope.Planning, AccessScope.UpdateGoal]), true);
});

test("A partial objective update preserves omitted fields in the validated input", () => {
    const input = { expectedRevision: 3, changes: { description: "External card reference" } };
    assert.deepEqual(goalUpdateSchema.parse(input), input);

    assert.equal(goalUpdateSchema.safeParse({ expectedRevision: 3, changes: {} }).success, false);
    assert.equal(goalUpdateSchema.safeParse({ expectedRevision: 3, changes: { id: 2 } }).success, false);
    assert.equal(goalUpdateSchema.safeParse({ changes: { title: "New title" } }).success, false);
});
