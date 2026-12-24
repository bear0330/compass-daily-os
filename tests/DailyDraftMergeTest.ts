import test from "node:test";
import assert from "node:assert/strict";
import { ConcurrentMerge } from "../src/domain/ConcurrentMerge.ts";
import { DailyDraftMerge } from "../src/domain/DailyDraftMerge.ts";
import { PersonalDailyMerge } from "../src/domain/PersonalDailyMerge.ts";
import { Phase } from "../src/shared/Contracts.ts";

const spaceDay = (content: string, journal = "") => ({ journal, goal: "", reflections: [{ itemId: 1, content }] });

test("Changes to different parts of a day are combined without a question", () => {
    const base = PersonalDailyMerge.empty("2026-12-24");
    const local = { ...base, journal: "Owner's note", water: 3 };
    const latest = { ...base, mood: "好", pdca: base.pdca.map(item => item.phase === Phase.Check ? { ...item, content: "Assistant's review" } : item) };

    const merge = new DailyDraftMerge();
    assert.deepEqual(merge.personal({ base }, local, latest), { ...latest, journal: "Owner's note", water: 3 });
    assert.deepEqual(merge.combined, []);
});

test("A cell written on both sides keeps both texts and tells where", () => {
    const merge = new DailyDraftMerge();
    const [reflection] = merge.space(2, { base: spaceDay("") }, spaceDay("Computer"), spaceDay("Phone")).reflections;

    assert.equal(reflection.content, "Phone" + ConcurrentMerge.divider + "Computer");
    assert.deepEqual(merge.combined, [{ spaceId: 2, field: "reflections", itemId: 1 }]);
});

test("Text that already contains the other version is not duplicated", () => {
    const merge = new DailyDraftMerge();

    assert.equal(merge.space(2, { base: spaceDay("") }, spaceDay("Draft, longer"), spaceDay("Draft")).reflections[0].content, "Draft, longer");
    assert.equal(merge.space(2, { base: spaceDay("") }, spaceDay("Draft"), spaceDay("Draft, longer")).reflections[0].content, "Draft, longer");
    assert.deepEqual(merge.combined, []);
});

test("Rewriting or clearing text after an unanswered save replaces that save", () => {
    const merge = new DailyDraftMerge();
    const known = { base: spaceDay("Old"), attempted: spaceDay("Sent") };

    assert.equal(merge.space(2, known, spaceDay("Rewritten"), spaceDay("Sent")).reflections[0].content, "Rewritten");
    assert.equal(merge.space(2, known, spaceDay(""), spaceDay("Sent")).reflections[0].content, "");
    assert.deepEqual(merge.combined, []);
});
