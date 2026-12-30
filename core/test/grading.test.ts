import test from "node:test";
import assert from "node:assert/strict";
import {
  balance,
  readGradeSkill,
  measureColor,
  gradePixel,
  colorCube,
} from "../src/services/grading.js";
import { planEdits } from "../src/services/planner.js";

test("grading preserves the black and white endpoints and bounds strong references", async () => {
  const rules = await readGradeSkill();
  const source = {
    low: 0.03,
    mid: 0.19,
    high: 0.55,
    chroma: 0.2,
    cast: [0.08, -0.03, 0.01],
  };
  const target = {
    low: 0.04,
    mid: 0.85,
    high: 0.98,
    chroma: 0.95,
    cast: [-0.2, 0.2, 0.1],
  };
  const grade = balance(source, target, "natural", rules);
  assert.equal(grade.stops, rules.exposureStops);
  assert.ok(grade.saturation <= rules.saturationLimit);
  assert.deepEqual(gradePixel([0, 0, 0], grade), [0, 0, 0]);
  assert.deepEqual(gradePixel([1, 1, 1], grade), [1, 1, 1]);
  assert.equal(colorCube(grade).trim().split("\n").length, 4914);
  const ramp = Array.from({ length: 101 }, (_, i) =>
    gradePixel([i / 100, i / 100, i / 100], grade),
  );
  assert.ok(
    ramp.every((v, i) =>
      v.every((c, j) => c >= 0 && c <= 1 && (!i || c >= ramp[i - 1][j])),
    ),
  );
});
test("borders and clipped white text do not bias the grade", () => {
  const scene = Buffer.alloc(300, 95);
  assert.deepEqual(
    measureColor(
      Buffer.concat([Buffer.alloc(450), scene, Buffer.alloc(240, 255)]),
    ),
    measureColor(scene),
  );
  assert.equal(measureColor(Buffer.alloc(450)), undefined);
  assert.ok(
    planEdits(["match reference", "keep original colors"], "natural")
      .bypassGrade,
  );
  assert.equal(
    planEdits(["no grade", "color grade this"], "natural").bypassGrade,
    false,
  );
});
test("skin protection attenuates warmth, with no change on identical profiles", async () => {
  const rules = await readGradeSkill();
  const source = {
    low: 0.07,
    mid: 0.42,
    high: 0.85,
    chroma: 0.16,
    cast: undefined,
  };
  const skin = [0.67, 0.46, 0.31];
  const pixel = (style: "natural" | "warm", skinStrength: number) =>
    gradePixel(
      skin,
      balance(source, source, style, { ...rules, skinStrength }),
    );
  assert.ok(
    pixel("natural", 1).every((c, i) => Math.abs(c - skin[i]) < 0.00001),
  );
  assert.ok(pixel("warm", rules.skinStrength)[0] < pixel("warm", 1)[0]);
});
