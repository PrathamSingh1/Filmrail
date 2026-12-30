import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { measureFrames } from "../src/services/reference.js";
import { planEdits } from "../src/services/planner.js";
import { timeScenes, type Shots } from "../src/services/style.js";
import { editOptions } from "../src/validation/input.js";
import { previousCut } from "../src/services/timing.js";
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
  const plan = planEdits(["match my reference duration"], "natural", assets[0]);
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
});

test("a style reference preserves the complete cut unless matching length is requested", () => {
  const ref = { width: 1080, height: 1920, duration: 3 };
  assert.equal(
    planEdits(["match my reference"], "natural", ref).limit,
    Infinity,
  );
  assert.equal(
    planEdits(["match my reference duration"], "natural", ref).limit,
    3,
  );
  assert.equal(
    planEdits(["without matching the reference duration"], "natural", ref)
      .limit,
    Infinity,
  );
  const options = editOptions.parse({});
  const prior = {
    id: "v1",
    sourceIds: ["a"],
    referenceId: null,
    options,
    prompt: "original",
    timeline: [{ offset: 0, assetId: "a", start: 2, end: 17, duration: 15 }],
  };
  const request = {
    sourceIds: ["a"],
    referenceId: "ref",
    options,
    prompt: "Apply the reference style.",
  };
  assert.equal(previousCut([prior], request)?.clips[0].duration, 15);
  assert.equal(
    previousCut([prior], { ...request, prompt: "match reference length" }),
    undefined,
  );
});

test("panel boundaries snap to nearby speech, preserve order and skip sub-frame changes", () => {
  const shots: Shots = [0, 1, 2].map((start) => ({
    start,
    layout: "glow",
    typography: true,
    line: 0.5,
    typeSize: 0.1,
    motion: 0.5,
    base: [0, 0, 0],
    accent: [20, 50, 60],
    ink: 255,
  }));
  assert.deepEqual(
    timeScenes(shots, 3, 12, [{ start: 4.09, end: 4.5, text: "now" }]).map(
      (s) => s.start,
    ),
    [0, 4.09, 8],
  );
  assert.equal(timeScenes(shots, 3, 0.2, []).length, 1);
});

test("reject out-of-bounds and oversized reference boards", () => {
  const board = {
    time: 143,
    count: 7,
    x: 0.307,
    y: 0.212,
    width: 0.681,
    height: 0.315,
  };
  const valid = (changes: Partial<typeof board>) =>
    editOptions.safeParse({
      referenceStyle: { mode: "auto", board: { ...board, ...changes } },
    }).success;
  assert.ok(valid({}));
  for (const invalid of [
    { time: -1 },
    { x: 0.35 },
    { count: 1.3 },
    { count: 13 },
    { height: 1 },
  ])
    assert.equal(valid(invalid), false);
});

const python =
  process.platform === "win32"
    ? ".cache/style-env/Scripts/python.exe"
    : ".cache/style-env/bin/python";
test(
  "measure caption samples, preserve pixels and keep expressions visible",
  { skip: !existsSync(python) || !existsSync(".cache/models/yunet.onnx") },
  () => {
    execFileSync(python, ["-I", "test/reference_pixels.py"], {
      windowsHide: true,
      stdio: "pipe",
    });
  },
);
