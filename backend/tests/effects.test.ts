import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import test from "node:test";
import { mediaDir } from "../src/config/environment.js";
import type { Run } from "../src/generated/prisma/client.js";
import { file, input, probeVideo, runTool } from "../src/lib/media.js";
import { planEdits } from "../src/service/planner.js";
import {
  buildTimeline,
  renderVideo,
  transitionTimes,
} from "../src/service/render.js";

const prompt =
  "add the subtle zoom in and zoom out so the video feel alive.\nand in the start add the zoom out with camera shutter\nthe transition sound does not apply on the whole video it should only have in one place at the 0 sec when camer shutter.";

test("explicit shutter placement overrides automatic sweeps, mute takes precedence", () => {
  const plan = planEdits(["Add sound effects at every cut", prompt], "natural");
  plan.hits = [2, 4];
  assert.deepEqual(transitionTimes(plan, []), [0]);
  assert.equal(plan.effects.drift, true);
  assert.equal(plan.effects.release, true);
  assert.deepEqual(
    planEdits(["camera shutter at 00:04.5"], "natural").effects.cue,
    { kind: "shutter", time: 4.5 },
  );
  assert.deepEqual(
    planEdits(["camera shutter on the 3rd second"], "natural").effects.cue,
    { kind: "shutter", time: 3 },
  );
  assert.equal(
    planEdits([prompt, "remove the shutter"], "natural").effects.cue,
    null,
  );
  plan.mute = true;
  assert.deepEqual(transitionTimes(plan, []), []);
});

test("a shutter at zero renders once and retains all footage, including the last clip", async (t) => {
  await mkdir(mediaDir, { recursive: true });
  const assets = ["red", "blue"].map((name) => ({
    name,
    id: randomUUID(),
    ownerId: null,
    width: 160,
    height: 90,
    duration: 2,
    hasAudio: false,
    createdAt: new Date(),
  }));
  const run = { id: randomUUID(), effort: "Low" } as Run;
  t.after(() =>
    Promise.all(
      [...assets, run]
        .map((a) => rm(file(a.id), { force: true }))
        .concat(rm(file(run.id, ".draft.mp4"), { force: true })),
    ).then(() => {}),
  );
  for (const asset of assets)
    await runTool("ffmpeg", [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=c=" + asset.name + ":d=2:r=24:s=160x90",
      "-c:v",
      "libx264",
      file(asset.id),
    ]);
  const signal = new AbortController().signal;
  const plan = planEdits(["Flash and sound effects", prompt], "natural");
  const clips = await buildTimeline(assets, plan, signal);
  const longCut = Array.from({ length: 6 }, (_, i) => ({
    assetId: assets[i % 2].id,
    start: 0,
    duration: 1.61,
    offset: i * 1.61,
  }));
  for (const preview of [true, false]) {
    const output = await renderVideo(
      run,
      assets,
      longCut,
      plan,
      false,
      preview,
      signal,
      () => {},
      new Map(),
    );
    assert.ok(Math.abs(output.duration - (preview ? 8 : 9.66)) < 0.05);
  }
  const info = await renderVideo(
    run,
    assets,
    clips,
    plan,
    false,
    false,
    signal,
    () => {},
    new Map(),
  );
  const path = file(run.id);
  await assert.rejects(
    probeVideo(path, { ...info, duration: 111 }),
    /verification failed/,
  );
  assert.ok(Math.abs(info.duration - 4) < 0.08);
  const { output } = await runTool("ffmpeg", [
    "-v",
    "error",
    ...input(path),
    "-ac",
    "1",
    "-ar",
    "48000",
    "-f",
    "s16le",
    "-",
  ]);
  let opening = 0,
    rest = 0;
  for (let i = 0; i < output.length; i += 2) {
    const peak = Math.abs(output.readInt16LE(i));
    if (i < 48000 * 2 * 0.25) opening = Math.max(peak, opening);
    else rest = Math.max(peak, rest);
  }
  assert.ok(opening > 1000 && rest < 20, "shutter only during opening");
  const { output: pixels } = await runTool("ffmpeg", [
    "-v",
    "error",
    ...input(path),
    "-vf",
    "scale=1:1,format=rgb24",
    "-f",
    "rawvideo",
    "-",
  ]);
  assert.ok(pixels[1] > pixels[25] + 40, "opening flash fades away");
  assert.ok(
    pixels.at(-1)! > 180 && pixels.at(-3)! < 40,
    "last frame still blue",
  );
});
