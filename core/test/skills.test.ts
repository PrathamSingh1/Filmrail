import test from "node:test";
import assert from "node:assert/strict";
import { resolveSkills, skillSlot } from "../src/services/skills.js";
import { planEdits } from "../src/services/planner.js";

const files = {
  global: "Cool grade\n## Reels\nMonochrome\n## Shorts\nNo zoom",
  "user-style": "Warm grade\nSlow zoom in",
};
test("specific platform rules take precedence unless a file is pinned", () => {
  const plan = (mode: "global" | "style" | "auto" | "off", prompt = "") =>
    planEdits(
      [...resolveSkills(files, "reels", mode, prompt).lines, prompt],
      "natural",
    );
  assert.equal(plan("auto").style, "mono");
  assert.equal(plan("style").style, "warm");
  assert.equal(plan("global").style, "mono");
  assert.equal(plan("global", "natural colors").style, "natural");
  assert.equal(plan("auto").zoom, "in");
  assert.equal(plan("off").zoom, "off");
  assert.equal(
    planEdits(resolveSkills(files, "shorts", "auto", "").lines, "natural").zoom,
    "off",
  );
});
test("only the two known local slots are writable", () => {
  assert.equal(skillSlot.safeParse("../.env").success, false);
});
