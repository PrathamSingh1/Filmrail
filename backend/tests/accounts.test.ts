import test from "node:test";
import assert from "node:assert/strict";
import { verifyIdentity } from "../src/service/accounts.js";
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
