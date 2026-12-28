import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { MulterError } from "multer";

export const reportError: ErrorRequestHandler = (error, _, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof ZodError)
    return res
      .status(400)
      .json({ error: "Invalid request. Check the fields and try again." });
  if (error instanceof MulterError)
    return res.status(400).json({ error: "Upload one video up to 1 GB." });
  if (error.status === 404 || error.code === "P2025")
    return res.status(404).json({ error: "Item not found." });
  console.error("Request failed", error.name, error.code);
  res
    .status(500)
    .json({
      error:
        "Could not complete this request. Check the API and database connection.",
    });
};
