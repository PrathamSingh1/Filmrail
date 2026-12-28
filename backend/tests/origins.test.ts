import assert from "node:assert/strict";
import { once } from "node:events";
import { request } from "node:http";
import test from "node:test";
import { port } from "../src/config/environment.js";

test("local editor ports can preflight edits and reject anonymous uploads", async (t) => {
  // No database requests are needed for preflights or session validation.
  process.env.DATABASE_URL ??= "postgresql://localhost/unused";
  const { app } = await import("../src/server/app.js");
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const testPort = address.port;

  async function send(origin: string, method: "OPTIONS" | "POST") {
    const req = request({
      hostname: "127.0.0.1",
      port: testPort,
      path: "/assets",
      method,
      headers: {
        Host: "127.0.0.1:" + port,
        Origin: origin,
        ...(method === "OPTIONS" && {
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "content-type",
        }),
      },
    });
    const response = once(req, "response");
    req.end();
    const [res] = await response;
    res.resume();
    return [res.statusCode, res.headers["access-control-allow-origin"]];
  }

  for (const host of ["localhost", "127.0.0.1"]) {
    for (const frontendPort of [3000, 3001]) {
      const origin = "http://" + host + ":" + frontendPort;
      assert.deepEqual(await send(origin, "OPTIONS"), [204, origin]);
      assert.deepEqual(await send(origin, "POST"), [401, origin]);
    }
  }
  for (const origin of ["https://unrelated.invalid", "http://localhost:8080"]) {
    assert.deepEqual(await send(origin, "POST"), [403, undefined]);
  }
});
