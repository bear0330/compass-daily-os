import test from "node:test";
import assert from "node:assert/strict";
import { AwarenessDraft } from "../src/domain/AwarenessDraft.ts";
import { AwarenessPicks } from "../src/domain/AwarenessPicks.ts";

const content = (changes = {}) => ({ ...AwarenessDraft.empty(600), ...changes });

test("Best moments join the success journal once and leave the owner's text as written", () => {
    const notes = [content({ positive: "Listened", isBest: true }), content({ positive: "Not picked" })].map((note, id) => ({ ...note, id, action: null }));

    assert.equal(AwarenessPicks.addBestToJournal("", notes), "Listened");
    assert.equal(AwarenessPicks.addBestToJournal("Took a walk\n", notes), "Took a walk\nListened");
    assert.equal(AwarenessPicks.addBestToJournal("Listened to Ann\n", notes), "Listened to Ann\n", "Text the owner already wrote is untouched");
});

test("Erasing a side releases its pick but keeps the other one", () => {
    const settled = AwarenessPicks.settle(content({ positive: "Listened", negative: " ", isBest: true, isImprovement: true }));

    assert.deepEqual([settled.isBest, settled.isImprovement], [true, false]);
});

test("A choice made here and text added elsewhere are both kept", () => {
    const base = content({ negative: "Impatient", todo: "Call back" });
    const merged = AwarenessDraft.merge({ base }, { ...base, todoDone: true }, { ...base, themeId: 3, nextTime: "Ask first" });

    assert.deepEqual(merged, { value: { ...base, todoDone: true, themeId: 3, nextTime: "Ask first" }, combined: [] });
});
