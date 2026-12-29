import assert from "node:assert/strict";
import test from "node:test";
import { planEdits } from "../src/services/planner.js";
import {
  previousCut,
  requestedDuration,
  timelineDuration,
} from "../src/services/timing.js";
import { editOptions } from "../src/validation/input.js";

const prompt =
  "add the subtle zoom in and zoom out so the video feel alive.\nand in the start add the zoom out with camera shutter\nthe transition sound does not apply on the whole video it should only have in one place at the 0 sec when camer shutter.";

test("effect positions and lengths cannot silently trim a video", () => {
  for (const text of [
    prompt,
    "shutter on the 0th second",
    "flash at 0s",
    "start zoom at 12.5 seconds",
    "zoom for 3s",
    "add a 2 second transition",
    "shutter at 00:04",
    "trim silence longer than 1 second",
    'title "12 seconds"',
    "fade at 1:05s",
  ]) {
    assert.equal(requestedDuration(text), undefined, text);
    assert.equal(
      planEdits(["Make a 30-second short", text], "natural").limit,
      30,
      text,
    );
  }
  assert.equal(planEdits([prompt], "natural").limit, Infinity);
  assert.equal(
    requestedDuration("Add a shutter at 0s and trim the video to 20 seconds"),
    20,
  );
  assert.equal(requestedDuration("Reverse clip order, 7 seconds"), 7);
  assert.equal(requestedDuration("make it 10s"), 10);
  assert.throws(() => requestedDuration("trim the video to 0 seconds"));
});

test("a motion revision recovers the valid edit before a legacy quarter-second export", () => {
  const current = {
    prompt,
    sourceIds: ["a"],
    referenceId: null,
    options: editOptions.parse({}),
  };
  const range = { assetId: "a", start: 0, end: 112, offset: 0, duration: 112 };
  const valid = {
    ...current,
    id: "good",
    prompt: "remove silences",
    timeline: [range],
  };
  const bad = {
    ...current,
    id: "bad",
    timeline: [{ ...range, end: 0.25, duration: 0.25 }],
  };
  assert.deepEqual(previousCut([bad, valid], current)?.clips, [range]);
  for (const prompt of [
    "shorten to 12 seconds",
    "reset to automatic cuts",
    "remove pauses",
    "speed up",
  ])
    assert.equal(previousCut([valid], { ...current, prompt }), undefined);
  assert.equal(
    previousCut([valid], { ...current, sourceIds: ["b"] }),
    undefined,
  );
  assert.throws(() => timelineDuration([{ ...range, offset: 2 }]));
  assert.throws(() => timelineDuration([]));
});
