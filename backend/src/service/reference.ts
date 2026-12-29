import { file, input, runTool } from "../lib/media.js";

const frameBytes = 32 * 18 * 3;
export function measureFrames(pixels: Buffer) {
  let light = 0,
    chroma = 0,
    warmth = 0;
  const cuts: number[] = [];
  const frames = Math.floor(pixels.length / frameBytes);
  if (!frames) throw new Error("No reference frames could be decoded.");
  for (let frame = 0; frame < frames; frame++) {
    let change = 0;
    for (let i = frame * frameBytes; i < (frame + 1) * frameBytes; i += 3) {
      const r = pixels[i],
        g = pixels[i + 1],
        b = pixels[i + 2];
      light += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      chroma += Math.max(r, g, b) - Math.min(r, g, b);
      warmth += r - b;
      if (frame)
        for (let c = i; c < i + 3; c++)
          change += Math.abs(pixels[c] - pixels[c - frameBytes]);
    }
    if (change / frameBytes > 44 && frame / 4 - (cuts.at(-1) ?? 0) >= 0.75)
      cuts.push(frame / 4);
  }
  const total = (frames * frameBytes) / 3;
  return {
    light: light / total,
    chroma: chroma / total,
    warmth: warmth / total,
    cuts,
  };
}
export async function sampleLook(
  id: string,
  signal: AbortSignal,
  seconds = 60,
) {
  const { output } = await runTool(
    "ffmpeg",
    [
      "-v",
      "error",
      ...input(file(id)),
      "-t",
      String(seconds),
      "-an",
      "-vf",
      "fps=4:round=up,scale=32:18:flags=area",
      "-pix_fmt",
      "rgb24",
      "-f",
      "rawvideo",
      "-",
    ],
    signal,
  );
  return measureFrames(output);
}
type Look = ReturnType<typeof measureFrames>;
export function matchColor(source: Look, target: Look) {
  const clamp = (x: number, limit: number) =>
    Math.max(-limit, Math.min(limit, x));
  const brightness = clamp((target.light - source.light) / 350, 0.12);
  const saturation = 1 + clamp((target.chroma - source.chroma) / 100, 0.35);
  const shift = clamp((target.warmth - source.warmth) / 450, 0.09);
  return (
    "eq=brightness=" +
    brightness.toFixed(3) +
    ":saturation=" +
    saturation.toFixed(3) +
    ",colorbalance=rm=" +
    shift.toFixed(3) +
    ":bm=" +
    (-shift).toFixed(3)
  );
}

export function lookDistance(a: Look, b: Look) {
  return (
    (Math.abs(a.light - b.light) +
      Math.abs(a.chroma - b.chroma) +
      Math.abs(a.warmth - b.warmth)) /
    255
  );
}
