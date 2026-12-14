import test from "node:test";
import assert from "node:assert/strict";
import { DailyEntry } from "../src/domain/DailyEntry.ts";
import { compassSchema, dailySchema } from "../src/shared/Contracts.ts";

test("An empty workspace permits recording immediately without objectives", () => {
    const entry = DailyEntry.createEmpty("2026-12-14");
    assert.equal(entry.id, null, "Reading a day must not create a database record");
    assert.equal(entry.reflections.length, 0, "No private reflections are seeded");
    assert.equal(dailySchema.safeParse(entry).success, true, "An empty day is a valid draft");
});

test("A compass cannot assign two items to the same position", () => {
    const items = Array.from({ length: 9 }, (_, index) => ({ id: index + 1, label: "Item " + index, position: index + 1 }));
    items[8].position = 1;
    assert.equal(compassSchema.safeParse({ name: "Life", items }).success, false, "Duplicate positions must be rejected");
});
