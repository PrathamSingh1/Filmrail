import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDecision } from "../src/service/director.js";
import { parseSubtitles } from "../src/service/captions.js";
import { instruction } from "../src/validation/input.js";
test("only bounded edit choices can leave the CLI", () => {
  const plan = {
    style: "cool",
    zoom: "out",
    zoomPercent: 11,
    cycleSeconds: 8,
    speed: 1,
    removePauses: true,
    clean: true,
    fade: false,
    broll: false,
    sfx: false,
    captions: false,
    mute: false,
    order: [],
  };
  assert.deepEqual(parseDecision(JSON.stringify(plan)), plan);
  for (const invalid of [
    { speed: 5 },
    { gradeFilter: "custom" },
    { order: [99] },
    { zoom: "unsafe" },
    { zoomPercent: 250 },
    { cycleSeconds: 0 },
  ])
    assert.throws(() => parseDecision(JSON.stringify({ ...plan, ...invalid })));
  assert.equal(instruction.shape.model.safeParse("MiniLM").success, false);
});
test("SRT and WebVTT timestamps stay on the source timebase", () => {
  const words = parseSubtitles(
    "WEBVTT\n\n00:01.000 --> 00:03.000\nA test\n\n2\r\n00:00:04,000 --> 00:00:05,000\r\n<i>subtitle</i>",
  );
  assert.deepEqual(words, [
    { text: "A", start: 1, end: 2 },
    { text: "test", start: 2, end: 3 },
    { text: "subtitle", start: 4, end: 5 },
  ]);
});
