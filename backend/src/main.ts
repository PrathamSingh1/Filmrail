import { mkdir } from "node:fs/promises";
import { mediaDir, port } from "./config/environment.js";
import { db } from "./lib/db.js";
import { app } from "./server/app.js";

await mkdir(mediaDir, { recursive: true });
const server = app.listen(port, "127.0.0.1", async () => {
  try {
    await db.run.updateMany({
      where: { status: "running" },
      data: { status: "failed", completedAt: new Date() },
    });
    console.log("Filmrail API ready on http://127.0.0.1:" + port);
  } catch {
    console.error("Check DATABASE_URL and apply the Filmrail migrations.");
    server.close();
  }
});
