import assert from "node:assert/strict";
import test from "node:test";
import {
  reasoningLevels,
  modelSettings,
  retryRequest,
  templateBrief,
  startedActions,
  editDefaults,
  receiveUpdate,
} from "../src/lib/studio.ts";
test("pending and bypassed actions stay hidden until work starts, including after reconnect", () => {
  const run = {
    id: "v1",
    events: [
      {
        id: "first",
        status: "completed",
        startedAt: "2026-01-01T01:00:00Z",
        sequence: 4,
      },
      { id: "second", status: "pending", sequence: 2 },
      { id: "third", status: "skipped", sequence: 5 },
    ],
  };
  assert.equal(startedActions(run).length, 1);
  const next = receiveUpdate([run], {
    event: {
      id: "second",
      runId: "v1",
      sequence: 6,
      status: "running",
      startedAt: "2026-01-01T01:00:05Z",
    },
  });
  assert.deepEqual(
    startedActions(next[0]).map((e) => e.id),
    ["first", "second"],
  );
});
test("review drafts never replay prior one-off marks or decisions", () => {
  const options = editDefaults({
    options: {
      platform: "reels",
      parentId: "old",
      marks: [{ time: 0 }],
      stylePad: { pace: 1, effects: 0.9 },
      soundtrackId: "track",
    },
  });
  assert.equal(options.soundtrackId, "track");
  assert.equal(options.platform, "reels");
  for (const key of ["parentId", "marks", "stylePad"])
    assert.equal(key in options, false);
});
test("templates carry the selected branch's brief across style-only revisions", () => {
  const a = { id: "a", status: "completed", prompt: "Grade this warm" };
  const b = { id: "b", status: "completed", prompt: "Make it cool" };
  const c = {
    id: "c",
    options: { parentId: "a" },
    prompt: "Apply the selected edit style.",
  };
  assert.equal(templateBrief(c, [a, b, c]), a.prompt);
});
test("retry restores the failed version's style and parent", () => {
  const request = {
    sourceIds: ["clip"],
    referenceId: null,
    model: "Codex",
    effort: "Medium",
    prompt: "Apply the selected edit style.",
    options: {
      stylePad: { pace: 0.92, effects: 0.71 },
      parentId: "v2",
      marks: [{ time: 2 }],
    },
  };
  assert.deepEqual(
    retryRequest({ ...request, status: "failed", id: "v3" }),
    request,
  );
});

test("reference selection persists across revisions without replaying derived scene data", () => {
  const referenceStyle = {
    mode: "graphic",
    board: { count: 7, x: 0.3, y: 0.2, width: 0.68, height: 0.315, time: 143 },
  };
  const prior = {
    referenceId: "demo",
    options: { referenceStyle, referenceScenes: [{ layout: "glow" }] },
  };
  const defaults = editDefaults(prior);
  assert.deepEqual(defaults.referenceStyle, referenceStyle);
  assert.ok(!("referenceScenes" in defaults));
  assert.equal(retryRequest(prior).referenceId, "demo");
  assert.deepEqual(retryRequest(prior).options.referenceStyle, referenceStyle);
});

test("Codex choices reflect the model and persist through revisions and retries", () => {
  assert.deepEqual(reasoningLevels({ levels: ["medium", "high"] }), [
    "auto",
    "medium",
    "high",
  ]);
  const run = {
    effort: "Low",
    model: "Codex",
    options: { reasoningEffort: "xhigh" },
  };
  assert.equal(editDefaults(run).reasoningEffort, "xhigh");
  assert.equal(retryRequest(run).options.reasoningEffort, "xhigh");
  assert.equal(retryRequest(run).effort, "Low");
  assert.equal(editDefaults({}).reasoningEffort, undefined);
});

test("changing GPT models keeps supported effort and resets incompatible effort", () => {
  const models = [
    { model: "gpt-a", isDefault: true, levels: ["low", "high"] },
    { model: "gpt-b", levels: ["high"] },
  ];
  const options = modelSettings(models, "gpt-b", "high");
  assert.deepEqual(options, { gptModel: "gpt-b", reasoningEffort: "high" });
  assert.equal(modelSettings(models, "gpt-b", "low").reasoningEffort, "auto");
  assert.equal(modelSettings(models, undefined, "low").reasoningEffort, "low");
  assert.equal(editDefaults({ options }).gptModel, "gpt-b");
  assert.equal(retryRequest({ options }).options.gptModel, "gpt-b");
});
