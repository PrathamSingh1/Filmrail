import { readCutawayPlan } from "../src/services/director.js";
import test from "node:test";
import assert from "node:assert/strict";
import {
  applyStyle,
  editHistory,
  placeInserts,
} from "../src/services/revision.js";
import { planEdits } from "../src/services/planner.js";
import { editOptions } from "../src/validation/input.js";
import { cameraFilter } from "../src/services/motion.js";
test("branch follows its chosen parent including old linear versions", () => {
  const rows = ["a", "b", "c", "d", "e"].map((id, i) => ({
    id,
    options: i < 3 ? null : { parentId: i === 3 ? "b" : "d" },
  }));
  assert.deepEqual(
    editHistory(rows, "e").map((r) => r.id),
    ["a", "b", "d", "e"],
  );
  assert.throws(() => editHistory(rows.slice(2), "e"));
});
test("style changes rhythm without cutting dialogue or replacing timed shutter", async () => {
  const p = planEdits(["camera shutter at 0 sec"], "natural");
  await applyStyle(p, { pace: 1, effects: 1 });
  assert.equal(p.speed, 1);
  assert.equal(p.cycleSeconds, 3);
  assert.equal(p.zoomPercent, 30);
  assert.equal(p.effects.cue?.time, 0);
  await applyStyle(p, { pace: 0, effects: 0 });
  assert.equal(p.zoom, "off");
  assert.equal(
    editOptions.safeParse({ stylePad: { pace: 3, effects: 0 } }).success,
    false,
  );
});
test("narrative cutaways use spoken keywords and cannot overlap", () => {
  const placements = placeInserts(
    ["street", "space", "rain"].map((id) => ({
      id,
      name: id + ".mp4",
      duration: 6,
    })),
    [
      { text: "Rain!", start: 4 },
      { text: "space", start: 12 },
    ],
    18,
  );
  assert.equal(placements[0].id, "rain");
  for (const [i, p] of placements.entries())
    assert.ok(p.start + p.duration <= (placements[i + 1]?.start ?? 18));
});
test("focus ranges stay on the output clock", () => {
  assert.match(
    cameraFilter("impact", 10, [2], undefined, 15, 6, [
      { time: 2, end: 4, x: 0.25, y: 0.25 },
    ]),
    /48-on,on-96/,
  );
});
test("cutaway concepts connect dialogue to filenames, then compare visual similarity", () => {
  const { tags, text } = readCutawayPlan(
    JSON.stringify({ keywords: [["surf", "waves"], ["rain"]], order: [2, 1] }),
  );
  assert.deepEqual(JSON.parse(text), { order: [2, 1] });
  const assets = ["coast", "clouds"].map((id, i) => ({
    id,
    name: id + ".mp4",
    tags: tags[i],
    duration: 4,
    distance: 1 - i,
  }));
  assert.equal(placeInserts(assets, [], 6)[0].id, "clouds");
  assert.equal(
    placeInserts(assets, [{ text: "waves!", start: 3 }], 6)[0].id,
    "coast",
  );
  assert.throws(() => readCutawayPlan(JSON.stringify({ keywords: [[1]] })));
});
