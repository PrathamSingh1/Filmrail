import test from "node:test";
import assert from "node:assert/strict";
import { receiveUpdate } from "../src/lib/studio.ts";

const run = { id: "v1", status: "running" };
const action = { id: "cut", runId: "v1", sequence: 1, status: "pending" };
const finished = { ...action, sequence: 3, status: "completed", progress: 100 };

test("replaying older events after reconnect never reverts a completed action", () => {
  const history = [
    {
      ...run,
      events: [action, { ...action, id: "mix", sequence: 2 }, finished],
    },
  ];
  let state = receiveUpdate([], { history });
  state = receiveUpdate(state, { event: action });
  state = receiveUpdate(state, { event: finished });
  assert.equal(state[0].events.length, 2);
  assert.deepEqual(state[0].events[0], finished);
});

test("a project revision preserves previous actions and a duplicate run update is idempotent", () => {
  let state = receiveUpdate([], { run });
  state = receiveUpdate(state, { event: action });
  state = receiveUpdate(state, { run: { ...run, status: "superseded" } });
  const revision = { ...run, id: "v2" };
  state = receiveUpdate(receiveUpdate(state, { run: revision }), {
    run: revision,
  });
  assert.equal(state.length, 2);
  assert.deepEqual(state[0].events, [action]);
  assert.deepEqual(state[1].events, []);
});
