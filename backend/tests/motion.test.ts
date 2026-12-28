import assert from "node:assert/strict";
import test from "node:test";
import { planEdits } from "../src/service/planner.js";
import { impactTimes, cameraFilter } from "../src/service/motion.js";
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
