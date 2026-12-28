import "dotenv/config";
import { resolve } from "node:path";

export const mediaDir = resolve("media");
export const port = Number(process.env.PORT || 4000);
// Next dev falls back to 3001 when the default port is occupied.
export const origins = [3000, 3001].flatMap((frontendPort) => [
  `http://127.0.0.1:${frontendPort}`,
  `http://localhost:${frontendPort}`,
]);
export const schema = "filmrail";

export function databaseUrl(direct = false) {
  const url = new URL(process.env.DATABASE_URL!);
  if (direct && url.hostname.endsWith(".neon.tech")) {
    url.hostname = url.hostname.replace("-pooler.", ".");
  }
  if (url.searchParams.get("sslmode") === "require")
    url.searchParams.set("sslmode", "verify-full");
  if (direct) url.searchParams.set("schema", schema);
  return url.toString();
}
