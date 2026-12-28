import test from "node:test";
import assert from "node:assert/strict";
import { locateEdit, locateSource, timecode } from "../src/lib/playback.ts";
const clips = [
  { assetId: "lake", start: 3, end: 9, duration: 3, offset: 0 },
  { assetId: "city", start: 2, end: 4, duration: 4, offset: 3 },
  { assetId: "lake", start: 4, end: 6, duration: 2, offset: 7 },
];
test("Before follows the correct source across cuts and playback rates", () => {
  assert.deepEqual(locateSource(clips, 1), {
    assetId: "lake",
    index: 0,
    time: 5,
  });
  assert.equal(locateSource(clips, 3).assetId, "city");
  assert.equal(locateSource(clips, 5).time, 3);
  assert.equal(locateSource([], 0), null);
});
test("After returns to the same use of a repeated shot", () => {
  for (const t of [0, 1, 3, 5, 7, 8, 9]) {
    const source = locateSource(clips, t);
    assert.equal(
      locateEdit(clips, source.assetId, source.time, source.index),
      t,
    );
  }
});
test("removed source time seeks to the closest retained frame boundary", () => {
  assert.equal(locateEdit(clips, "lake", 1), 0);
  assert.equal(locateEdit(clips, "city", 10), 7);
  assert.equal(locateEdit(clips, "missing", 1), 0);
});
test("timecode carries across minute and hour boundaries", () => {
  assert.equal(timecode(59.999), "1:00.00");
  assert.equal(timecode(3600.05), "60:00.05");
});
