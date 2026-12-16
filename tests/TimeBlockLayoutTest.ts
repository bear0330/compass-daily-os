import test from "node:test";
import assert from "node:assert/strict";
import { TimeBlockLayout } from "../src/web/TimeBlockLayout.ts";
import type { TimeBlock } from "../src/shared/TimeBlockContracts.ts";

test("Overlapping and cross-hour appointments expand only their occupied slots", () => {
    const blocks: TimeBlock[] = [
        { id: 1, date: "2026-12-16", title: "Short call", startMinute: 525, durationMinutes: 30, objectiveId: null, executionId: null },
        { id: 2, date: "2026-12-16", title: "Parallel work", startMinute: 540, durationMinutes: 15, objectiveId: null, executionId: null },
        { id: 3, date: "2026-12-16", title: "Follow-up", startMinute: 555, durationMinutes: 15, objectiveId: null, executionId: null },
    ];

    for (const editable of [false, true]) {
        const layout = new TimeBlockLayout(blocks, editable);
        const compactHeight = editable ? 54 : 34;

        assert.equal(layout.heightBetween(420, 480), compactHeight);
        assert.equal(layout.heightBetween(600, 660), compactHeight);
        assert.equal(layout.heightBetween(510, 525), compactHeight / 4);

        for (const block of blocks) {
            assert.ok(layout.heightBetween(block.startMinute, block.startMinute + block.durationMinutes) >= 44);
        }

        for (let minute = 420; minute <= 1440; minute += 5) {
            assert.ok(Math.abs(layout.minuteAt(layout.position(minute)) - minute) < 0.001);
        }

        assert.equal(layout.minuteAt(-10), 420);
        assert.equal(layout.minuteAt(layout.position(1440) + 10), 1440);
    }
});
