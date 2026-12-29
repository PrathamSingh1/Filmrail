import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { once } from "node:events";
import config from "../../shared/src/desktop.json" with { type: "json" };
import { createDesktopService } from "../../core/dist/src/server/app.js";
import { db } from "../../core/dist/src/lib/db.js";

const key = randomBytes(32).toString("hex");
const host = "127.0.0.1:" + config.port;
const app = createDesktopService(
  resolve("../desktop/dist"),
  host,
  config.header,
  key,
);
await mkdir("media", { recursive: true });
const server = app.listen(config.port, "127.0.0.1");
process.stdin
  .on("end", () => {
    server.close();
    process.exit(0);
  })
  .resume();
await once(server, "listening");
console.log("READY " + host + " " + config.header + " " + key);
try {
  // Only recover interrupted jobs after this process has claimed the service port.
  const startedAt = { lt: new Date() };
  await db.run.updateMany({
    where: { status: "running", startedAt },
    data: { status: "failed", completedAt: new Date() },
  });
} catch {
  console.error("Database unavailable. Check core/.env and migrations.");
}
