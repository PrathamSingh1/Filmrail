import test from "node:test";
import assert from "node:assert/strict";
import { activeModel } from "../src/lib/studio.ts";
test("old drafts and disconnected models resolve to an available account", () => {
  const profile = { preferred: "Claude", connected: ["Claude"] };
  for (const previous of [undefined, "", "MiniLM", "Codex", "BGE Small"])
    assert.equal(activeModel(profile, previous), "Claude");
  assert.equal(
    activeModel({ ...profile, connected: ["Codex", "Claude"] }, "Codex"),
    "Codex",
  );
});
