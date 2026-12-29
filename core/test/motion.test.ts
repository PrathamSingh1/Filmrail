import assert from "node:assert/strict";
import test from "node:test";
import { mkdir } from "node:fs/promises";
import { editOptions } from "../src/validation/input.js";
import { mediaDir } from "../src/config/environment.js";
import { runTool } from "../src/lib/media.js";
import { planEdits } from "../src/services/planner.js";
import { impactTimes, cameraFilter } from "../src/services/motion.js";
const reviews = [
  "make subtle zoom in and zoom outs",
  "the zoom in and zoom out is too subtle make it more visible.",
  "add the dynamic zoom in and zoom outs",
  "zoom in and zoom out should be intense",
];

test("a five-second cycle remains aligned to the 24 fps output clock", () => {
  const { zoom } = editOptions.parse({ zoom: "cycle" });
  assert.equal(zoom, "cycle");
  assert.match(cameraFilter(zoom, 111, [], undefined, 24, 5), /on\/120\)/);
});

test("review requests raise the actual rendered zoom, independent of playback speed", async () => {
  await mkdir(mediaDir, { recursive: true });
  const widths: number[] = [];
  for (const [index, percent] of [6, 14, 17, 24].entries()) {
    const plan = planEdits(reviews.slice(0, index + 1), "natural");
    assert.equal(plan.zoom, "cycle");
    assert.equal(plan.zoomPercent, percent);
    const camera = cameraFilter(
      plan.zoom,
      20,
      [],
      plan.effects,
      plan.zoomPercent,
      plan.cycleSeconds,
    );
    const { output } = await runTool("ffmpeg", [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=black:s=240x240:r=24:d=6,drawbox=x=70:y=70:w=100:h=100:color=white:t=fill",
      "-vf",
      camera + ",select='eq(n," + plan.cycleSeconds * 12 + ")',format=gray",
      "-frames:v",
      "1",
      "-f",
      "rawvideo",
      "-",
    ]);
    const width = output
      .subarray(240 * 120, 240 * 121)
      .filter((x) => x > 128).length;
    assert.ok(
      Math.abs(width - 100 - percent) <= 2,
      "measured " + width + " pixels at " + percent + "%",
    );
    widths.push(width);
  }
  assert.equal(new Set(widths).size, 4);
});
test("motion revisions change mode and timing without moving the dialogue", () => {
  const strong = planEdits([reviews[0], "make them intense"], "natural");
  assert.equal(strong.zoomPercent, 24);
  assert.equal(strong.cycleSeconds, 5);
  assert.equal(planEdits([...reviews, "only zoom out"], "natural").zoom, "out");
  assert.equal(planEdits([...reviews, "remove zoom"], "natural").zoom, "off");
  assert.equal(
    planEdits([...reviews, "less intense"], "natural").zoomPercent,
    18,
  );
  assert.equal(
    planEdits([...reviews, "speed up the zoom"], "natural").speed,
    1,
  );
  assert.equal(
    planEdits([...reviews, "zoom in and out by 20% every 6 seconds"], "natural")
      .cycleSeconds,
    6,
  );
  assert.equal(
    planEdits([...reviews, "stronger audio"], "natural").zoomPercent,
    24,
  );
});
test("camera speed and clip speed are independent", () => {
  const plan = planEdits(["slow zoom out"], "natural");
  assert.equal(plan.speed, 1);
  assert.equal(plan.zoom, "out");
  assert.equal(planEdits(["zoom in", "no zoom"], "warm").zoom, "off");
});
test("targeted motion locks to spoken words and ignores absent phrases", () => {
  const words = ["The", "secret", "is", "simple!"].map((text, i) => ({
    text,
    start: i * 0.5,
    end: i * 0.5 + 0.4,
  }));
  const plan = planEdits(['Zoom on "the secret"'], "cool");
  assert.equal(plan.zoom, "impact");
  assert.deepEqual(impactTimes(words, plan.impactPhrase), [0]);
  assert.deepEqual(impactTimes(words, "never said"), []);
  assert.equal(impactTimes(words, "").length, 1);
  assert.equal(cameraFilter("impact", 2, []), "null");
});
