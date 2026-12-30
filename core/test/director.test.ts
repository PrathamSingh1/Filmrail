import { test } from "node:test";
import assert from "node:assert/strict";
import {
  plannerArgs,
  parseDecision,
  previousDecision,
  saveDecision,
} from "../src/services/director.js";
import { planEdits } from "../src/services/planner.js";
import { parseSubtitles } from "../src/services/captions.js";
import { editOptions, instruction } from "../src/validation/input.js";
test("reviews apply only requested changes on top of the saved decision", () => {
  const initial = planEdits(
    ["warm, clean dialogue, subtle zoom in and out, add captions"],
    "natural",
  );
  const saved = saveDecision(initial, []);
  const unchanged = {
    zoom: null,
    zoomPercent: null,
    cycleSeconds: null,
    style: null,
    clean: null,
    fade: null,
    sfx: null,
    captions: null,
    mute: null,
  };
  const zoom = parseDecision(
    JSON.stringify({ ...unchanged, zoomPercent: 24, cycleSeconds: 5 }),
    saved,
  );
  assert.deepEqual(zoom, { ...saved, zoomPercent: 24, cycleSeconds: 5 });
  const grade = parseDecision(
    JSON.stringify({ ...unchanged, style: "mono", captions: false }),
    zoom,
  );
  assert.deepEqual(grade, { ...zoom, style: "mono", captions: false });
  for (const patch of [
    { speed: 2 },
    { order: [] },
    { zoomPercent: 100 },
    { style: "unknown" },
  ])
    assert.throws(() =>
      parseDecision(JSON.stringify({ ...unchanged, ...patch }), saved),
    );
});
test("older reviews with a hidden cycle retain that motion instead of a discarded impact mode", () => {
  const plan = planEdits(["make subtle zoom in and zoom outs"], "natural");
  const { zoomPercent, cycleSeconds, ...legacy } = saveDecision(plan, []);
  const saved = previousDecision(
    { decision: { ...legacy, zoom: "impact" } },
    plan,
  );
  assert.equal(saved?.zoom, "cycle");
  assert.equal(saved?.zoomPercent, zoomPercent);
  assert.equal(saved?.cycleSeconds, cycleSeconds);
});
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

test("reasoning only overrides explicit Codex plans and leaves render settings alone", () => {
  const defaults = plannerArgs("Codex", "decision.json");
  assert.ok(defaults.includes("--ignore-user-config"));
  assert.equal(
    defaults.some((arg) => arg.startsWith("model_reasoning_effort=")),
    false,
  );
  assert.deepEqual(plannerArgs("Codex", "decision.json", "auto"), defaults);
  for (const level of [
    "low",
    "medium",
    "high",
    "xhigh",
    "max",
    "ultra",
    "persistent",
  ]) {
    const { reasoningEffort } = editOptions.parse({ reasoningEffort: level });
    const args = plannerArgs("Codex", "decision.json", reasoningEffort);
    const index = args.indexOf('model_reasoning_effort="' + level + '"');
    assert.equal(args[index - 1], "-c");
    args.splice(index - 1, 2);
    assert.deepEqual(args, defaults);
    assert.deepEqual(
      plannerArgs("Claude", "decision.json", reasoningEffort),
      plannerArgs("Claude", "decision.json"),
    );
  }
  assert.equal(
    editOptions.safeParse({ reasoningEffort: "unsupported" }).success,
    false,
  );
});

test("explicit GPT selection and reasoning reach Codex together and stay out of Claude", () => {
  const options = editOptions.parse({
    gptModel: "gpt-test",
    reasoningEffort: "high",
  });
  const args = plannerArgs(
    "Codex",
    "schema",
    options.reasoningEffort,
    options.gptModel,
  );
  assert.equal(args[args.indexOf("--model") + 1], "gpt-test");
  assert.ok(args.includes('model_reasoning_effort="high"'));
  assert.equal(plannerArgs("Codex", "schema").includes("--model"), false);
  assert.deepEqual(
    plannerArgs("Claude", "schema", "high", "gpt-test"),
    plannerArgs("Claude", "schema"),
  );
  assert.equal(editOptions.safeParse({ gptModel: "--help" }).success, false);
});
