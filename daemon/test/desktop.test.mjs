import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("../../core", import.meta.url)));
process.env.DATABASE_URL = "postgresql://localhost/unused";
const { createDesktopService } =
  await import("../../core/dist/src/server/app.js");
test("only the desktop session can load the editor and request assets", async (t) => {
  const host = "127.0.0.1:47368",
    header = "X-Filmrail-Desktop";
  const app = createDesktopService(
    fileURLToPath(new URL("../../desktop", import.meta.url)),
    host,
    header,
    "test",
  );
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const { request } = await import("node:http");
  async function status(path, headers) {
    const req = request({
      hostname: "127.0.0.1",
      port: server.address().port,
      path,
      headers: { Host: host, ...headers },
    });
    const response = once(req, "response");
    req.end();
    const [res] = await response;
    res.resume();
    return res.statusCode;
  }
  assert.equal(await status("/", {}), 403);
  assert.equal(
    await status("/", { [header]: "test", Origin: "http://localhost:3000" }),
    403,
  );
  assert.equal(await status("/", { [header]: "test" }), 200);
  assert.equal(await status("/workspace", { [header]: "test" }), 401);
});
