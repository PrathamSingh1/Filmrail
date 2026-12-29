import express from "express";
import { account } from "../routes/account.js";
import { studio } from "../routes/studio.js";
import { reportError } from "../middleware/errors.js";

export function createDesktopService(
  ui: string,
  host: string,
  header: string,
  key: string,
) {
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    const origin = req.get("origin");
    if (
      req.get("host") !== host ||
      (origin && origin !== "http://" + host) ||
      req.get(header) !== key
    ) {
      res.sendStatus(403);
      return;
    }
    res.set("Cache-Control", "private, no-store");
    res.set(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    );
    res.set("X-Content-Type-Options", "nosniff");
    next();
  });
  app.use(
    express.static(ui, { cacheControl: false }),
    express.json({ limit: "128kb" }),
    account,
    studio,
    reportError,
  );
  return app;
}
