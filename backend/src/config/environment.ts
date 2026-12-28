import "dotenv/config";
import { resolve } from "node:path";

export const mediaDir = resolve("media");
export const port = Number(process.env.PORT || 4000);
export const origins = ["http://127.0.0.1:3000", "http://localhost:3000"];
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
