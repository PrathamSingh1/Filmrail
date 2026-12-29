import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { Platform } from "./planner.js";
import type { Instruction } from "../validation/input.js";

export const skillSlot = z.enum(["global", "user-style"]);
export const skillFile = z.object({ content: z.string().max(24000) });
type Slot = z.infer<typeof skillSlot>;
type Skills = Record<Slot, string>;
const pathFor = (slot: Slot, owner: string) =>
  join("skills", owner, slot, "SKILL.md");

async function readSlot(slot: Slot, owner: string) {
  try {
    return await readFile(pathFor(slot, owner), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  }
}
export async function readSkills(owner: string): Promise<Skills> {
  return {
    global: await readSlot("global", owner),
    "user-style": await readSlot("user-style", owner),
  };
}
export async function saveSkill(slot: Slot, content: string, owner: string) {
  await mkdir(join("skills", owner, slot), { recursive: true });
  const path = pathFor(slot, owner);
  const temp = path + "." + randomUUID() + ".tmp";
  await writeFile(temp, content, "utf8");
  await rename(temp, path);
}

// The planner only interprets plain edit directions. Never execute file contents.
function directions(markdown: string, platform: Platform) {
  const defaults: string[] = [],
    specific: string[] = [];
  let section: Platform | "all" = "all";
  const body = markdown
    .replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "")
    .replace(/\x60{3}[\s\S]*?\x60{3}/g, "");
  for (const line of body.split(/\r?\n/)) {
    if (/^#+\s/.test(line)) {
      section = /instagram|reels/i.test(line)
        ? "reels"
        : /youtube|shorts/i.test(line)
          ? "shorts"
          : /original/i.test(line)
            ? "original"
            : "all";
    } else if (line.trim()) {
      const instruction = line.trim().replace(/^[-*]\s+/, "");
      if (section === "all") defaults.push(instruction);
      else if (section === platform) specific.push(instruction);
    }
  }
  return { defaults, specific };
}
export function resolveSkills(
  files: Skills,
  platform: Platform,
  priority: Instruction["options"]["priority"],
  prompt: string,
) {
  if (priority === "off") return { lines: [], summary: "Skills off" };
  const global = directions(files.global, platform);
  const style = directions(files["user-style"], platform);
  const mode =
    priority === "auto" && /\b(use|prefer|follow) global\b/i.test(prompt)
      ? "global"
      : priority;
  const lines =
    mode === "global"
      ? [
          ...style.defaults,
          ...style.specific,
          ...global.defaults,
          ...global.specific,
        ]
      : mode === "style"
        ? [
            ...global.defaults,
            ...global.specific,
            ...style.defaults,
            ...style.specific,
          ]
        : [
            ...global.defaults,
            ...style.defaults,
            ...global.specific,
            ...style.specific,
          ];
  const priorityLabel =
    mode === "auto"
      ? "platform rules first"
      : mode === "global"
        ? "global first"
        : "user style first";
  return {
    lines,
    summary: lines.length
      ? lines.length + " skill rules · " + priorityLabel
      : "No matching skill rules",
  };
}
