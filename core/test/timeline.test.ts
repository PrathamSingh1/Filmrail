import test from "node:test";
import assert from "node:assert/strict";
import { manualTimeline } from "../src/services/render.js";
import { editOptions } from "../src/validation/input.js";

test("timeline ranges preserve source offsets and retime relative to the edit", () => {
  const result = manualTimeline(
    [
      { assetId: "a", start: 2, end: 5 },
      { assetId: "a", start: 0.5, end: 2 },
    ],
    0.75,
  );
  assert.deepEqual(result, [
    { assetId: "a", start: 2, duration: 4, offset: 0 },
    { assetId: "a", start: 0.5, duration: 2, offset: 4 },
  ]);
});
test("reject empty and backwards timelines", () => {
  assert.equal(editOptions.safeParse({ ranges: [] }).success, false);
  assert.equal(
    editOptions.safeParse({
      ranges: [{ assetId: crypto.randomUUID(), start: 4, end: 3 }],
    }).success,
    false,
  );
});
