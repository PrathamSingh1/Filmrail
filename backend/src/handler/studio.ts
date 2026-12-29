import { randomUUID } from "node:crypto";
import { rename, rm } from "node:fs/promises";
import type { RequestHandler } from "express";
import { db } from "../lib/db.js";
import { file, input, probeAsset, runTool } from "../lib/media.js";
import { readHistory, streams } from "../repository/history.js";
import { id } from "../validation/input.js";

export const importVideo: RequestHandler = async (req, res) => {
  if (!req.file)
    return res.status(400).json({ error: "Select video or audio." });
  const key = randomUUID();
  try {
    const info = await probeAsset(req.file.path);
    if (info.width)
      await runTool("ffmpeg", [
        "-v",
        "error",
        ...input(req.file.path),
        "-frames:v",
        "1",
        "-vf",
        "scale=320:-2",
        file(key, ".jpg"),
      ]);
    await rename(req.file.path, file(key));
    const name = Buffer.from(req.file.originalname, "latin1")
      .toString("utf8")
      .slice(0, 200);
    const asset = await db.asset.create({
      data: { id: key, name, ...info, ownerId: res.locals.account.id },
    });
    res.status(201).json(asset);
  } catch {
    await Promise.all(
      [req.file.path, file(key), file(key, ".jpg")].map((path) =>
        rm(path, { force: true }),
      ),
    );
    res.status(422).json({
      error:
        "Could not import this file. Use a valid video or audio file under one hour.",
    });
  }
};

export const streamProject: RequestHandler = async (req, res) => {
  const projectId = id.parse(req.params.id);
  const send = (message: unknown) =>
    res.write("data: " + JSON.stringify(message) + "\n\n");
  const buffer: unknown[] = [];
  let ready = false;
  const listen = (message: unknown) =>
    ready ? send(message) : buffer.push(message);
  streams.on(projectId, listen);
  const ping = setInterval(() => {
    if (ready) res.write(": ping\n\n");
  }, 15000);
  const signal = res.locals.account.controller.signal;
  const stop = () => res.end();
  signal.addEventListener("abort", stop, { once: true });
  res.on("close", () => {
    signal.removeEventListener("abort", stop);
    streams.off(projectId, listen);
    clearInterval(ping);
  });
  const history = await readHistory(projectId);
  if (signal.aborted || res.destroyed) return;
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no",
  });
  send({ history });
  buffer.forEach(send);
  buffer.length = 0;
  ready = true;
};
