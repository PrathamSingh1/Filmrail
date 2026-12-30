import { readFile } from "node:fs/promises";
import { z } from "zod";
import { file, input, runTool } from "../lib/media.js";
import type { Plan, Style } from "./planner.js";
import type { Clip } from "./render.js";

const limits = z.strictObject({
  exposureStops: z.number().min(0).max(1),
  balanceLimit: z.number().min(0).max(0.15),
  contrastLimit: z.number().min(0).max(0.4),
  saturationLimit: z.number().min(0).max(0.5),
  pivot: z.number().min(0.2).max(0.7),
  skinStrength: z.number().min(0).max(1),
  matchStrength: z.number().min(0).max(1),
});
type Rules = z.infer<typeof limits>;
export async function readGradeSkill() {
  const path = "style-skills/color-grading/SKILL.md";
  try {
    const skill = await readFile(path, "utf8");
    return limits.parse(JSON.parse(skill.split("```json")[1].split("```")[0]));
  } catch {
    throw Error("Check the color limits in core/" + path + ".");
  }
}

const clamp = (x: number, min = 0, max = 1) => Math.min(max, Math.max(min, x));
const bound = (x: number, max: number) => clamp(x, -max, max);
const luminance = (r: number, g: number, b: number) =>
  0.2126 * r + 0.7152 * g + 0.0722 * b;

export function measureColor(rgb: Buffer) {
  const levels: number[] = [],
    saturation: number[] = [];
  const neutral = [0, 0, 0];
  let count = 0;
  for (let i = 0; i + 2 < rgb.length; i += 3) {
    const r = rgb[i] / 255,
      g = rgb[i + 1] / 255,
      b = rgb[i + 2] / 255;
    const y = luminance(r, g, b);
    if (y < 0.025 || y > 0.975) continue;
    levels.push(y);
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    saturation.push(spread);
    if (y > 0.28 && y < 0.88 && spread < 0.067) {
      neutral[0] += r / y - 1;
      neutral[1] += g / y - 1;
      neutral[2] += b / y - 1;
      count++;
    }
  }
  if (!levels.length) return;
  levels.sort((a, b) => a - b);
  saturation.sort((a, b) => a - b);
  const percentile = (p: number) => levels[Math.floor(levels.length * p)];
  return {
    mid: percentile(0.5),
    low: percentile(0.05),
    high: percentile(0.95),
    chroma: saturation[Math.floor(0.7 * levels.length)],
    cast:
      count >= Math.max(16, 0.04 * levels.length)
        ? neutral.map((v) => v / count)
        : undefined,
  };
}
type Scope = NonNullable<ReturnType<typeof measureColor>>;

// Source IDs are immutable. Reuse only the numeric scope measurements, never pixels.
const measurements = new Map<string, Scope>();
async function sampleRanges(
  id: string,
  ranges: { start: number; duration: number }[],
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const key = JSON.stringify([id, ranges]);
  const cached = measurements.get(key);
  if (cached) return cached;
  const duration = ranges.reduce((sum, c) => sum + c.duration, 0);
  const count = Math.min(9, Math.max(1, Math.ceil(duration / 2)));
  const frames: Buffer[] = [];
  for (let i = 0; i < count; i++) {
    let time = ((i + 0.5) * duration) / count;
    for (const range of ranges) {
      if (time >= range.duration) {
        time -= range.duration;
        continue;
      }
      const { output } = await runTool(
        "ffmpeg",
        [
          "-v",
          "error",
          "-ss",
          String(range.start + time),
          ...input(file(id)),
          "-frames:v",
          "1",
          "-vf",
          "scale=96:54:flags=area,format=rgb24",
          "-f",
          "rawvideo",
          "-",
        ],
        signal,
      );
      if (output.length) frames.push(output);
      break;
    }
  }
  const scope = measureColor(Buffer.concat(frames));
  if (scope) {
    if (measurements.size >= 128)
      measurements.delete(measurements.keys().next().value!);
    measurements.set(key, scope);
  }
  return scope;
}

export function balance(
  source: Scope | undefined,
  target: Scope | undefined,
  style: Style,
  rules: Rules,
) {
  const { matchStrength: strength } = rules;
  const range = source ? source.high - source.low : 0;
  const useful = source && range > 0.08 && source.mid > 0.07;
  const reference =
    target && target.high - target.low > 0.08 ? target : undefined;
  const desired = reference?.mid ?? clamp(source?.mid ?? 0.4, 0.32, 0.53);
  const stops = useful
    ? bound(
        2.2 * Math.log2(desired / source.mid) * strength,
        rules.exposureStops,
      )
    : 0;
  const separation = useful
    ? ((reference ? reference.high - reference.low : clamp(range, 0.64, 0.82)) -
        range) *
      strength
    : 0;
  const richness =
    reference && source ? (reference.chroma - source.chroma) * strength : 0;
  const cast = [0, 1, 2].map((i) =>
    source?.cast
      ? bound(
          ((reference?.cast?.[i] ?? 0) - source.cast[i]) * strength,
          rules.balanceLimit,
        )
      : 0,
  );
  return {
    stops,
    cast,
    style,
    pivot: rules.pivot,
    skinStrength: rules.skinStrength,
    contrast: bound(
      separation + (style === "cinematic" ? 0.1 : 0),
      rules.contrastLimit,
    ),
    saturation: bound(
      richness + (style === "cinematic" ? -0.06 : 0),
      rules.saturationLimit,
    ),
  };
}
export type Grade = ReturnType<typeof balance>;

export function gradePixel([r, g, b]: number[], grade: Grade) {
  const { pivot, stops, contrast, style, skinStrength, cast } = grade;
  const y = luminance(r, g, b);
  if (y === 0 || y === 1) return [r, g, b];
  // A smooth hue weight prevents abrupt boundaries on cheeks and lips.
  const skin =
    clamp((r - g) * 12) *
    clamp((g - b + 0.01) * 18) *
    clamp((y - 0.08) * 6) *
    clamp((0.96 - y) * 6);
  const strength = 1 - skin * (1 - skinStrength);
  const gain = 2 ** (stops / 2.2);
  const exposed = (y * gain) / (1 + y * (gain - 1));
  const tone =
    exposed + contrast * (exposed - pivot) * 4 * exposed * (1 - exposed);
  if (style === "mono") return [tone, tone, tone];
  const warm =
    style === "warm"
      ? 0.048
      : style === "cool"
        ? -0.048
        : style === "cinematic"
          ? (y - pivot) * 0.085
          : 0;
  const chroma = Math.max(r, g, b) - Math.min(r, g, b);
  const sat = 1 + grade.saturation * strength * (1 - chroma);
  return [r, g, b].map((v, i) => {
    const tint = (cast[i] + (1 - i) * warm) * strength * 4 * y * (1 - y);
    return clamp((tone + ((v - y) * sat * tone) / y) * (1 + tint));
  });
}

// FFmpeg reads red fastest. Interpolate a bounded cube instead of evaluating JS per frame.
export function colorCube(grade: Grade) {
  const lines = ["LUT_3D_SIZE 17"];
  for (let b = 0; b <= 16; b++)
    for (let g = 0; g <= 16; g++)
      for (let r = 0; r <= 16; r++)
        lines.push(
          gradePixel([r / 16, g / 16, b / 16], grade)
            .map((v) => v.toFixed(6))
            .join(" "),
        );
  return lines.join("\n") + "\n";
}

export async function prepareGrades(
  plan: Plan,
  clips: Clip[],
  reference: { id: string; duration: number } | undefined,
  signal: AbortSignal,
  report: (p: number) => void,
) {
  const rules = await readGradeSkill();
  const target = reference
    ? await sampleRanges(
        reference.id,
        [{ start: 0, duration: reference.duration }],
        signal,
      )
    : undefined;
  const sources = new Set([
    ...clips.map((c) => c.assetId),
    ...plan.inserts.map((i) => i.id),
  ]);
  const summary: string[] = [];
  for (const id of sources) {
    const ranges = clips
      .filter((c) => c.assetId === id)
      .map((c) => ({ start: c.start, duration: c.duration * plan.speed }));
    for (const insert of plan.inserts)
      if (insert.id === id)
        ranges.push({ start: 0, duration: insert.duration });
    const scope = await sampleRanges(id, ranges, signal);
    const grade = balance(
      scope,
      target,
      reference ? "natural" : plan.style,
      rules,
    );
    plan.grades.set(id, grade);
    summary.push(
      grade.stops.toFixed(2) +
        " stops, contrast " +
        Math.round(100 * grade.contrast) +
        "%, saturation " +
        (grade.style === "mono" ? -100 : Math.round(100 * grade.saturation)) +
        "%",
    );
    report(Math.floor((95 * summary.length) / sources.size));
  }
  return (
    (target
      ? "Reference match"
      : reference
        ? "Reference lacked tonal range. Used source balance"
        : plan.style + " grade") +
    " · " +
    summary.join(" · ")
  );
}
