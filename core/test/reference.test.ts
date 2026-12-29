import assert from "node:assert/strict";
import test from "node:test";
import { measureFrames, matchColor } from "../src/services/reference.js";
import { planEdits } from "../src/services/planner.js";
import { buildTimeline } from "../src/services/render.js";

test("reference cuts rotate silent clips without repeating frames", async () => {
  const dark = Buffer.alloc(32 * 18 * 3 * 4, 20);
  const light = Buffer.alloc(dark.length, 210);
  const profile = measureFrames(Buffer.concat([dark, light, dark]));
  assert.deepEqual(profile.cuts, [1, 2]);
  const assets = ["a", "b"].map((id) => ({
    id,
    name: id,
    ownerId: null,
    duration: 3,
    width: 80,
    height: 60,
    createdAt: new Date(),
    hasAudio: false,
  }));
  const plan = planEdits(["match my reference"], "natural", assets[0]);
  plan.referenceCuts = profile.cuts;
  const clips = await buildTimeline(assets, plan, new AbortController().signal);
  assert.deepEqual(
    clips.map((c) => [c.assetId, c.start, c.duration]),
    [
      ["a", 0, 1],
      ["b", 0, 1],
      ["a", 1, 1],
    ],
  );
  assert.equal(
    planEdits(["natural colors"], "warm", assets[0]).matchReference,
    false,
  );
  assert.match(
    matchColor(measureFrames(dark), measureFrames(light)),
    /brightness=0.120/,
  );
});
