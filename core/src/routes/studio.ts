import {
  inspectAccount,
  accountIssue,
  modelIssue,
} from "../services/accounts.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { access } from "node:fs/promises";
import { requireAccount } from "./account.js";
import { z } from "zod";
import { parseSubtitles } from "../services/captions.js";
import { writeFile } from "node:fs/promises";
import { Router } from "express";
import multer from "multer";
import { mediaDir } from "../config/environment.js";
import { importVideo, streamProject } from "../handler/studio.js";
import { db } from "../lib/db.js";
import { file } from "../lib/media.js";
import { startEdit } from "../services/editor.js";
import {
  readSkills,
  saveSkill,
  skillSlot,
  skillFile,
} from "../services/skills.js";
import { id, instruction, named, projectEdit } from "../validation/input.js";

export const studio = Router({ caseSensitive: true });
studio.use(requireAccount);
studio.param("id", async (req, res, next, value) => {
  const key = id.parse(value);
  const ownerId = res.locals.account.id;
  const where = { id: key, ownerId };
  const owned = req.path.startsWith("/projects/")
    ? await db.project.findUnique({ where })
    : req.path.startsWith("/assets/") ||
        ["poster", "original"].includes(String(req.params.kind))
      ? await db.asset.findUnique({ where })
      : await db.run.findFirst({ where: { id: key, project: { ownerId } } });
  if (!owned) return res.sendStatus(404);
  next();
});
studio.put("/assets/:id/subtitles", async (req, res) => {
  const text = z.string().max(120000).parse(req.body?.text);
  const words = parseSubtitles(text);
  if (!words.length)
    return res
      .status(400)
      .json({ error: "Choose a timed SRT or WebVTT subtitle file." });
  await writeFile(
    file(id.parse(req.params.id), ".words.json"),
    JSON.stringify(words),
  );
  res.json({ words: words.length });
});
studio.get("/skills", async (_, res) => {
  res
    .set("Cache-Control", "no-store")
    .json(await readSkills(res.locals.account.id));
});
studio.put("/skills/:slot", async (req, res) => {
  const slot = skillSlot.parse(req.params.slot);
  const { content } = skillFile.parse(req.body);
  await saveSkill(slot, content, res.locals.account.id);
  res.json({ saved: true });
});
const upload = multer({
  dest: mediaDir,
  limits: { files: 1, fileSize: 1024 ** 3 },
});
studio.get("/workspace", async (_, res) => {
  const where = { ownerId: res.locals.account.id };
  const [projects, folders, assets] = await Promise.all([
    db.project.findMany({ where, orderBy: { updatedAt: "desc" } }),
    db.folder.findMany({ where, orderBy: { name: "asc" } }),
    db.asset.findMany({ where, orderBy: { createdAt: "desc" } }),
  ]);
  res.json({ projects, folders, assets });
});
studio.post("/folders", async (req, res) => {
  res.status(201).json(
    await db.folder.create({
      data: { ...named.parse(req.body), ownerId: res.locals.account.id },
    }),
  );
});
studio.post("/projects", async (req, res) => {
  res.status(201).json(
    await db.project.create({
      data: { ...named.parse(req.body), ownerId: res.locals.account.id },
    }),
  );
});
studio.patch("/projects/:id", async (req, res) => {
  const data = projectEdit.parse(req.body);
  if (
    data.folderId &&
    !(await db.folder.findUnique({
      where: { id: data.folderId, ownerId: res.locals.account.id },
    }))
  )
    return res.sendStatus(404);
  res.json(
    await db.project.update({
      where: { id: id.parse(req.params.id), ownerId: res.locals.account.id },
      data,
    }),
  );
});
studio.post("/assets", upload.single("video"), importVideo);
studio.post("/media/:id/reveal", async (req, res) => {
  const key = id.parse(req.params.id);
  const run = await db.run.findUnique({
    where: { id: key, status: "completed" },
  });
  if (!run) return res.sendStatus(404);
  const path = file(key);
  await access(path);
  if (process.platform === "win32") {
    // Explorer may return status 1 when handing off to an existing window.
    await promisify(execFile)("explorer.exe", ["/select,", path]).catch(
      (error) => {
        if (error.code !== 1) throw error;
      },
    );
  } else if (process.platform === "darwin")
    await promisify(execFile)("open", ["-R", path]);
  else await promisify(execFile)("xdg-open", [mediaDir]);
  res.json({ opened: true });
});
studio.get("/media/:id/:kind", async (req, res) => {
  const key = id.parse(req.params.id);
  const kind = req.params.kind;
  if (kind === "poster") return res.sendFile(file(key, ".jpg"));
  if (kind === "original") return res.sendFile(file(key));
  const run = await db.run.findUnique({ where: { id: key } });
  if (kind === "draft" && run?.preview)
    return res.sendFile(file(key, ".draft.mp4"));
  if (run?.status === "completed") {
    if (kind === "subtitles")
      return res.download(
        file(key, ".srt"),
        "filmrail-" + key.slice(0, 8) + ".srt",
      );
    if (kind === "download")
      return res.download(file(key), "filmrail-" + key.slice(0, 8) + ".mp4");
    if (kind === "final") return res.sendFile(file(key));
  }
  res.sendStatus(404);
});
studio.get("/projects/:id/events", streamProject);
studio.post("/projects/:id/runs", async (req, res) => {
  const edit = instruction.parse(req.body);
  if (!res.locals.account.connected.includes(edit.model))
    return res
      .status(403)
      .json({ error: "Check your signed-in CLI account and reconnect." });
  if (edit.model === "Codex") {
    const problem = modelIssue(
      res.locals.account.codexModels ?? [],
      edit.options,
    );
    if (problem) return res.status(400).json({ error: problem });
  }
  const result = await inspectAccount(edit.model);
  const issue = accountIssue(result, res.locals.account.email);
  if (issue)
    return res
      .status(result.status === "unavailable" ? 503 : 403)
      .json({ error: issue });
  const run = await startEdit(
    id.parse(req.params.id),
    edit,
    res.locals.account,
  );
  if (!run) return res.status(400).json({ error: "Select available footage." });
  res.status(202).json(run);
});
