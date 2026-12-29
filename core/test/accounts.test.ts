import test from "node:test";
import assert from "node:assert/strict";
import {
  accountIssue,
  retryProbe,
  verifyIdentity,
} from "../src/services/accounts.js";
test("only official signed-in accounts with email can enter a workspace", () => {
  const email = "Editor@Example.com";
  assert.deepEqual(verifyIdentity("Codex", { type: "chatgpt", email }), {
    model: "Codex",
    email: email.toLowerCase(),
    status: "ready",
  });
  assert.equal(
    verifyIdentity("Claude", { authMethod: "claude.ai", loggedIn: true, email })
      .status,
    "ready",
  );
  for (const account of [
    null,
    { type: "chatgpt" },
    { type: "apiKey", email },
    { email },
    { authMethod: "api_key", loggedIn: true, email },
    { authMethod: "oauth_token", loggedIn: true, email },
    { authMethod: "claude.ai", loggedIn: false, email },
  ]) {
    for (const model of ["Codex", "Claude"] as const)
      assert.equal(verifyIdentity(model, account).status, "signed-out");
  }
});
test("retry temporary CLI failures but never accept an unverified or different user", async () => {
  let calls = 0;
  const result = await retryProbe(
    async () =>
      ++calls < 3
        ? { model: "Codex", status: "unavailable" }
        : { model: "Codex", status: "ready", email: "a@example.org" },
    0,
  );
  assert.equal(calls, 3);
  assert.equal(accountIssue(result, "a@example.org"), undefined);
  assert.match(accountIssue(result, "b@example.org")!, /changed/);
  assert.match(
    accountIssue({ model: "Codex", status: "unavailable" }, "a@example.org")!,
    /three attempts/,
  );
});
