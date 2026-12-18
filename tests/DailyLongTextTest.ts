import { test } from "node:test";
import { strict as assert } from "node:assert";
import { spaceDailyValueSchema } from "../src/shared/PersonalDailyContracts.ts";

test("long compass reflections can be saved", () => {
    const text = "當日想法與觀察".repeat(3000);
    const result = spaceDailyValueSchema.safeParse({ journal: "", goal: "", reflections: [{ itemId: 1, content: text }] });

    assert.equal(result.success, true, "A long reflection should pass the daily save contract");
});
