import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { databaseUrl, schema } from "../config/environment.js";

const adapter = new PrismaPg(
  { connectionString: databaseUrl(), max: 6 },
  { schema },
);
export const db = new PrismaClient({ adapter });
