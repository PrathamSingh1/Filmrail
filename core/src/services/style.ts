import { createHash, randomUUID } from "node:crypto";
import { readFile, writeFile, rename, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
import { z } from "zod";
import { file } from "../lib/media.js";
import type { Instruction } from "../validation/input.js";
import { zones, type Word } from "./captions.js";
import type { Platform } from "./planner.js";

type Options = Instruction["options"];
const rgb = z.array(z.number().min(0).max(255)).length(3);
const unit = z.number().min(0).max(1);
const scenes = z
  .array(
    z.object({
      start: z.number().nonnegative(),
      motion: unit,
      pullBack: z.boolean().optional(),
      caption: z
        .object({
          line: unit,
          center: unit,
          height: unit,
          light: z.boolean(),
          caps: z.boolean(),
          accent: rgb.nullable(),
          samples: z.number().int().positive(),
        })
        .optional(),
      typeSize: unit,
      line: unit,
      base: rgb,
      accent: rgb,
      ink: z.number(),
      typography: z.boolean(),
      layout: z.enum([
        "footage",
        "stage",
        "glow",
        "poster",
        "paper",
        "contact",
        "strips",
        "silhouette",
      ]),
    }),
  )
  .min(1)
  .max(240);
export type Shots = z.infer<typeof scenes>;
export type Composition = {
  shots: Shots;
  cues: Word[];
  motion: boolean;
  brand?: Options["brand"];
  zone: (typeof zones)[Platform];
};

async function worker(
  task: "style" | "compose",
  settings: object,
  signal: AbortSignal,
  report: (percent: number) => void,
) {
  signal.throwIfAborted();
  const python = resolve(
    ".cache/style-env",
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
  );
  const proc = spawn(python, ["-I", "analysis/" + task + ".py"], {
    windowsHide: true,
    signal,
    timeout: 3600000,
  });
  let diagnostic = "",
    result = "";
  proc.stderr.on("data", (chunk) => {
    diagnostic = (diagnostic + chunk).slice(-800);
  });
  createInterface({ input: proc.stdout }).on("line", (line) => {
    if (/^\d+$/.test(line)) report(Number(line));
    else result = line;
  });
  const done = new Promise<number | null>((resolve, reject) => {
    proc.once("error", reject);
    proc.once("close", resolve);
    proc.stdin.on("error", reject);
  });
  proc.stdin.end(JSON.stringify(settings));
  const code = await done.catch((error) => {
    diagnostic += String(error);
    return null;
  });
  signal.throwIfAborted();
  if (code !== 0 || !result) {
    console.warn("Reference worker failed", task, diagnostic);
    if (/Panel too small|No frame/.test(diagnostic))
      throw Error(
        "Choose a larger reference row and a frame inside the recording.",
      );
    throw Error(
      "Reference " +
        (task === "style" ? "analysis" : "compositing") +
        " failed. Run npm run setup:analysis in core or choose Color only.",
    );
  }
  return JSON.parse(result);
}

export async function inspectStyle(
  asset: { id: string; duration: number },
  settings: Options["referenceStyle"],
  signal: AbortSignal,
  report: (p: number) => void,
) {
  if (settings?.board && settings.board.time >= asset.duration)
    throw Error("Select a frame before the end of the reference.");
  // Imported assets are immutable. Changing the mode or crop must invalidate the measurements.
  signal.throwIfAborted();
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify([
        asset.duration,
        settings?.mode ?? "auto",
        settings?.board,
      ]),
    )
    .digest("hex")
    .slice(0, 20);
  const cache = file(asset.id, ".reference-v2.json");
  try {
    const prior = JSON.parse(
      await readFile(cache, { encoding: "utf8", signal }),
    );
    if (prior.fingerprint === fingerprint) return scenes.parse(prior.shots);
  } catch {
    signal.throwIfAborted();
  }
  const result = await worker(
    "style",
    {
      input: file(asset.id),
      duration: asset.duration,
      mode: settings?.mode ?? "auto",
      board: settings?.board,
    },
    signal,
    report,
  );
  const shots = scenes.parse(result);
  const temporary = cache + "." + randomUUID();
  try {
    await writeFile(temporary, JSON.stringify({ fingerprint, shots }), {
      signal,
    });
    await rename(temporary, cache);
  } catch {
    signal.throwIfAborted();
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
  return shots;
}

// Panels have no time axis. Share the cut evenly, then snap changes to nearby speech.
// Real clips retain their relative shot lengths. Neither operation trims a source.
export function timeScenes(
  shots: Shots,
  span: number,
  duration: number,
  cues: Word[],
) {
  const timed: Shots = [];
  let index = 0;
  for (const shot of shots) {
    const target = (shot.start * duration) / span;
    if (target >= duration) break;
    while (
      index + 1 < cues.length &&
      Math.abs(cues[index + 1].start - target) <
        Math.abs(cues[index].start - target)
    )
      index++;
    const nearest = cues[index]?.start;
    const start =
      target && nearest !== undefined && Math.abs(nearest - target) <= 0.16
        ? nearest
        : target;
    if (
      timed.length &&
      (start - timed.at(-1)!.start < 0.25 || duration - start < 0.16)
    )
      continue;
    timed.push({ ...shot, start });
  }
  return timed;
}

export function composite(
  composition: Composition,
  input: string,
  output: string,
  duration: number,
  crf: string,
  signal: AbortSignal,
  report: (p: number) => void,
) {
  return worker(
    "compose",
    { ...composition, input, output, duration, crf },
    signal,
    report,
  );
}
