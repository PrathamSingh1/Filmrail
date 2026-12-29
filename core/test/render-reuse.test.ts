import { applyStyle } from "../src/services/revision.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import test from "node:test";
import { mediaDir } from "../src/config/environment.js";
import type { Run } from "../src/generated/prisma/client.js";
import { file, probeAsset, probeVideo, runTool } from "../src/lib/media.js";
import { planEdits } from "../src/services/planner.js";
import { renderVideo } from "../src/services/render.js";
test("verify ducked dialogue and copy only unchanged streams across edits", async (t) => {
  await mkdir(mediaDir, { recursive: true });
  const asset = {
    id: randomUUID(),
    ownerId: null,
    name: "A",
    duration: 1,
    width: 160,
    height: 90,
    createdAt: new Date(),
    hasAudio: true,
  };
  const ids = Array.from({ length: 4 }, () => randomUUID());
  t.after(async () => {
    for (const id of [...ids, asset.id])
      for (const suffix of [".mp4", ".mp4.json"])
        await rm(file(id, suffix), { force: true });
  });
  await runTool("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=s=160x90:r=24:d=1",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=400:duration=1",
    "-c:v",
    "libx264",
    "-c:a",
    "aac",
    file(asset.id),
  ]);
  const plan = planEdits(["normal speed"], "natural");
  const projectId = randomUUID();
  const render = (i: number) =>
    renderVideo(
      {
        id: ids[i],
        projectId,
        effort: "Low",
        options: {
          parentId: ids[i - 1],
          soundtrackId: i ? asset.id : undefined,
        },
      } as unknown as Run,
      [asset],
      [{ assetId: asset.id, duration: 1, start: 0, offset: 0 }],
      plan,
      false,
      false,
      new AbortController().signal,
      () => {},
      new Map(),
    );
  await render(0);
  const mix = await render(1);
  assert.ok(mix.reuseVideo && !mix.reuseAudio && !mix.warning);
  plan.zoom = "impact";
  plan.hits = [0.5];
  plan.focus = [{ time: 0.5, x: 0.7, y: 0.3 }];
  const zoom = await render(2);
  assert.ok(!zoom.reuseVideo && zoom.reuseAudio);
  const repeat = await render(3);
  assert.ok(repeat.reuseVideo && repeat.reuseAudio);
});
test("standalone audio can be a soundtrack but never a rendered video", async (t) => {
  await mkdir(mediaDir, { recursive: true });
  const audio = file(randomUUID());
  t.after(() => rm(audio, { force: true }));
  await runTool("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "sine=d=0.5",
    "-f",
    "wav",
    audio,
  ]);
  const info = await probeAsset(audio);
  assert.equal(info.width, 0);
  assert.equal(info.hasAudio, true);
  await assert.rejects(probeVideo(audio));
});
test("all five graph skills produce distinct decoded frames on identical footage", async (t) => {
  await mkdir(mediaDir, { recursive: true });
  const id = randomUUID(),
    run = { id: randomUUID(), effort: "Low" } as Run;
  t.after(async () => {
    await rm(file(id), { force: true });
    await rm(file(run.id, ".draft.mp4"), { force: true });
  });
  await runTool("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=s=320x180:d=2:r=24",
    "-c:v",
    "libx264",
    file(id),
  ]);
  const asset = {
    id,
    ownerId: null,
    name: "test",
    width: 320,
    height: 180,
    duration: 2,
    createdAt: new Date(),
    hasAudio: false,
  };
  const frames = new Set<string>(),
    sections = new Set<string>();
  for (const [pace, effects] of [
    [0.92, 0.71],
    [0.1, 0.9],
    [0.5, 0.5],
    [0.8, 0.2],
    [0.1, 0.2],
  ]) {
    const plan = planEdits([], "natural");
    sections.add(await applyStyle(plan, { pace, effects }));
    await renderVideo(
      run,
      [asset],
      [{ assetId: id, start: 0, offset: 0, duration: 2 }],
      plan,
      false,
      true,
      new AbortController().signal,
      () => {},
      new Map(),
    );
    const { output } = await runTool("ffmpeg", [
      "-v",
      "error",
      "-ss",
      "1",
      "-i",
      file(run.id, ".draft.mp4"),
      "-frames:v",
      "1",
      "-vf",
      "scale=64:36",
      "-f",
      "rawvideo",
      "-",
    ]);
    assert.ok(output.length);
    frames.add(output.toString("base64"));
  }
  assert.equal(sections.size, 5);
  assert.equal(frames.size, 5);
});
