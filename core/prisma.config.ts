import "dotenv/config";
import { defineConfig } from "prisma/config";
import { databaseUrl } from "./src/config/environment.js";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: databaseUrl(true) },
});
