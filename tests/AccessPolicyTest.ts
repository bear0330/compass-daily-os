import test from "node:test";
import assert from "node:assert/strict";
import { AccessPolicy } from "../src/domain/AccessPolicy.ts";
import { AccessScope } from "../src/shared/AccessContracts.ts";

test("Label creation requires planning access and does not permit renaming or archiving labels", () => {
    const scopes = [AccessScope.Planning, AccessScope.CreateLabel];
    const labels = "https://example.test/api/v1/spaces/1/labels";
    const creation = new Request(labels, { method: "POST" });

    assert.equal(AccessPolicy.allows(creation, 1, scopes), true, "Both permissions allow creation");
    assert.equal(AccessPolicy.allows(creation, 1, [AccessScope.CreateLabel]), false, "Creation requires reading existing labels");
    assert.equal(AccessPolicy.allows(creation, 1, [AccessScope.Planning, AccessScope.UpdateGoal]), false, "Goal editing does not grant label creation");

    for (const method of ["PUT", "DELETE"]) {
        assert.equal(AccessPolicy.allows(new Request(labels + "/2", { method }), 1, scopes), false, method + " remains owner-only");
    }
});
