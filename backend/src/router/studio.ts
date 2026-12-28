import { Router } from "express";
import multer from "multer";
import { mediaDir } from "../config/environment.js";
import { importVideo, streamProject } from "../handler/studio.js";
import { db } from "../lib/db.js";
import { file } from "../lib/media.js";
import { startEdit } from "../service/editor.js";
import {
  readSkills,
  saveSkill,
  skillSlot,
  skillFile,
} from "../service/skills.js";
import { id, instruction, named, projectEdit } from "../validation/input.js";

export const studio = Router();
studio.get("/skills", async (_, res) => {
  res.set("Cache-Control", "no-store").json(await readSkills());
});
studio.put("/skills/:slot", async (req, res) => {
  const slot = skillSlot.parse(req.params.slot);
  const { content } = skillFile.parse(req.body);
  await saveSkill(slot, content);
  res.json({ saved: true });
});
const upload = multer({
  dest: mediaDir,
  limits: { files: 1, fileSize: 1024 ** 3 },
});
studio.get("/workspace", async (_, res) => {
  const [projects, folders, assets] = await Promise.all([
    db.project.findMany({ orderBy: { updatedAt: "desc" } }),
    db.folder.findMany({ orderBy: { name: "asc" } }),
    db.asset.findMany({ orderBy: { createdAt: "desc" } }),
  ]);
  res.json({ projects, folders, assets });
});
studio.post("/folders", async (req, res) => {
  res.status(201).json(await db.folder.create({ data: named.parse(req.body) }));
});
studio.post("/projects", async (req, res) => {
  res
    .status(201)
    .json(await db.project.create({ data: named.parse(req.body) }));
});
studio.patch("/projects/:id", async (req, res) => {
  res.json(
    await db.project.update({
      where: { id: id.parse(req.params.id) },
      data: projectEdit.parse(req.body),
    }),
  );
});
studio.post("/assets", upload.single("video"), importVideo);
studio.get("/media/:id/:kind", async (req, res) => {
  const key = id.parse(req.params.id);
  const kind = req.params.kind;
  if (kind === "poster") return res.sendFile(file(key, ".jpg"));
  if (kind === "original") return res.sendFile(file(key));
  const run = await db.run.findUnique({ where: { id: key } });
  if (kind === "draft" && run?.preview)
    return res.sendFile(file(key, ".draft.mp4"));
  if (run?.status === "completed") {
    if (kind === "download")
      return res.download(file(key), "filmrail-" + key.slice(0, 8) + ".mp4");
    if (kind === "final") return res.sendFile(file(key));
  }
  res.sendStatus(404);
});
studio.get("/projects/:id/events", streamProject);
studio.post("/projects/:id/runs", async (req, res) => {
  const run = await startEdit(
    id.parse(req.params.id),
    instruction.parse(req.body),
  );
  if (!run) return res.status(400).json({ error: "Select available footage." });
  res.status(202).json(run);
});
