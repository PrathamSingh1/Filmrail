import assert from "node:assert/strict";
import test from "node:test";

test("splitting through a word preserves a single cue even after reordering", () => {
  const a = { assetId: "a", start: 0, duration: 1, offset: 0 };
  const b = { ...a, start: 1, offset: 1 };
  const transcript = new Map([
    ["a", [{ text: "speech", start: 0.85, end: 1.2 }]],
  ]);
  const [cue] = mapDialogue([a, b], 1, transcript);
  assert.equal(cue.start, 0.85);
  assert.equal(cue.end, 1.2);
  const swapped = mapDialogue(
    [
      { ...b, offset: 0 },
      { ...a, offset: 1 },
    ],
    1,
    transcript,
  );
  assert.equal(swapped.length, 1);
  assert.equal(swapped[0].start, 0);
});
import {
  captionCues,
  captionTrack,
  mapDialogue,
} from "../src/services/captions.js";
import { planEdits } from "../src/services/planner.js";

const words = "The sun is setting. Over the mountains"
  .split(" ")
  .map((text, i) => ({ text, start: i * 0.25, end: i * 0.25 + 0.21 }));
test("requested SF Pro and uppercase survive follow-up instructions", () => {
  const plan = planEdits(
    ["SF Pro captions in all caps", "fix the framing"],
    "natural",
  );
  assert.equal(plan.uppercase, true);
  assert.match(
    captionTrack(words, "shorts", 9 / 16, plan.sfPro),
    /Caption,SF Pro Display,/,
  );
});
test("short captions keep words in order and never overlap", () => {
  for (const limit of [1, 2] as const) {
    const cues = captionCues(words, limit, 2);
    assert.equal(
      cues.map((c) => c.text).join(" "),
      words.map((w) => w.text).join(" "),
    );
    assert.ok(
      cues.every(
        (c, i) =>
          c.text.split(" ").length <= limit &&
          c.end <= (cues[i + 1]?.start ?? 2),
      ),
    );
  }
});
test("source words follow trimmed and retimed clips", () => {
  const result = mapDialogue(
    [{ assetId: "a", start: 0.5, duration: 0.25, offset: 3 }],
    2,
    new Map([["a", words]]),
  );
  assert.deepEqual(
    result.map((w) => w.text),
    ["is", "setting."],
  );
  assert.equal(result[0].start, 3);
  assert.ok(result[1].end <= 3.25);
});
test("Reels and Shorts position captions separately", () => {
  const reels = planEdits(
    ["Instagram reel with single-word captions"],
    "natural",
  );
  const shorts = planEdits(["YouTube Shorts with captions"], "natural");
  assert.equal(reels.aspect, 9 / 16);
  assert.equal(reels.captionWords, 1);
  assert.equal(shorts.platform, "shorts");
  assert.notEqual(
    captionTrack(words, reels.platform, reels.aspect),
    captionTrack(words, shorts.platform, shorts.aspect),
  );
});
