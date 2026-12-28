import cors from "cors";
import express from "express";
import { origins, port } from "../config/environment.js";
import { reportError } from "../middleware/errors.js";
import { studio } from "../router/studio.js";

export const app = express();
app.use((req, res, next) => {
  const origin = req.get("origin");
  if (
    (origin && !origins.includes(origin)) ||
    !["127.0.0.1:" + port, "localhost:" + port].includes(req.get("host") ?? "")
  ) {
    res.sendStatus(403);
    return;
  }
  next();
});
app.use(
  cors({ origin: origins }),
  express.json({ limit: "128kb" }),
  studio,
  reportError,
);
