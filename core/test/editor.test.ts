import test from "node:test";
import assert from "node:assert/strict";
import { planEdits } from "../src/services/planner.js";
import { buildTimeline } from "../src/services/render.js";
import { instruction } from "../src/validation/input.js";

test("preserving filler cuts differs from keeping the spoken fillers", () => {
  const prompt = "Remove all the silences, and filler words";
  assert.equal(
    planEdits([prompt, "Keep the silence and filler cuts"], "natural")
      .removeFillers,
    true,
  );
  assert.equal(
    planEdits([prompt, "Keep the filler words"], "natural").removeFillers,
    false,
  );
});

test("new directions preserve earlier choices and override the grade", () => {
  const plan = planEdits(
    ['Warm vertical cut with title "Arrival"', "Make it monochrome"],
    "natural",
  );
  assert.equal(plan.style, "mono");
  assert.equal(plan.title, "Arrival");
  assert.equal(plan.aspect, 9 / 16);
});

test("clip ranges respect the total duration and source order", async () => {
  const sources = ["one", "two"].map((id) => ({
    id,
    name: id,
    ownerId: null,
    width: 100,
    height: 200,
    hasAudio: false,
    duration: 5,
    createdAt: new Date(),
  }));
  const clips = await buildTimeline(
    sources,
    planEdits(["Reverse clip order, 7 seconds"], "natural"),
    new AbortController().signal,
  );
  assert.deepEqual(
    clips.map((c) => [c.assetId, c.offset, c.duration]),
    [
      ["two", 0, 5],
      ["one", 5, 2],
    ],
  );
});

test("invalid references are rejected before reaching media tools", () => {
  assert.equal(
    instruction.safeParse({
      sourceIds: ["../../env"],
      prompt: "edit",
      referenceId: null,
      model: "Codex",
      effort: "Low",
    }).success,
    false,
  );
});
