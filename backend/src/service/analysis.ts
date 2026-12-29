import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
import { z } from "zod";
import { file } from "../lib/media.js";

const python = resolve(
  ".cache/vision",
  process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
);
const speech = z.array(
  z.object({
    text: z.string().min(1),
    start: z.number().nonnegative(),
    end: z.number().positive(),
  }),
);
const faces = z.array(
  z.object({
    start: z.number().nonnegative(),
    center: z.number().min(0).max(1).nullable(),
    span: z.number().nonnegative(),
  }),
);
export type Shot = z.infer<typeof faces>[number];
type Source = { id: string; duration: number };

async function analyze<T>(
  kind: "speech" | "faces",
  schema: z.ZodType<T>,
  source: Source,
  signal: AbortSignal,
  report: (percent: number) => void,
): Promise<T> {
  signal.throwIfAborted();
  const cache = file(
    source.id,
    kind === "faces" ? ".faces-v2.json" : ".speech.json",
  );
  try {
    return schema.parse(
      JSON.parse(await readFile(cache, { encoding: "utf8", signal })),
    );
  } catch {
    signal.throwIfAborted();
  }
  const worker = spawn(
    python,
    [
      "-I",
      "analysis/analyze.py",
      kind,
      file(source.id),
      String(source.duration),
    ],
    {
      signal,
      timeout: 3600000,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, HF_HUB_OFFLINE: "1" },
    },
  );
  let output = "";
  let diagnostic = "";
  worker.stderr.on("data", (chunk) => {
    diagnostic = (diagnostic + chunk).slice(-500);
  });
  const lines = createInterface({ input: worker.stdout });
  lines.on("line", (line) => {
    if (/^\d+$/.test(line)) report(Number(line));
    else output = line;
  });
  const code = await new Promise<number | null>((resolve, reject) => {
    worker.once("error", reject);
    worker.once("close", resolve);
  });
  signal.throwIfAborted();
  if (code !== 0) {
    console.warn("Offline analysis failed", kind, diagnostic);
    throw Error(
      "Offline analysis unavailable. Run npm run setup:analysis in backend.",
    );
  }
  const data = schema.parse(JSON.parse(output));
  const temp = cache + "." + randomUUID();
  try {
    await writeFile(temp, output, { signal });
    await rename(temp, cache);
  } finally {
    await rm(temp, { force: true });
  }
  return data;
}

export const detectScenes = (
  source: Source,
  signal: AbortSignal,
  report: (percent: number) => void,
) => analyze("faces", faces, source, signal, report);

export const transcribeSpeech = (
  source: Source,
  signal: AbortSignal,
  report: (percent: number) => void,
) => analyze("speech", speech, source, signal, report);
