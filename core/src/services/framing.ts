import { detectScenes, type Shot } from "./analysis.js";
import type { Asset } from "../generated/prisma/client.js";

export type Framing = Map<string, Shot[]>;

export async function frameSources(
  sources: Asset[],
  framing: Framing,
  signal: AbortSignal,
  report: (percent: number) => void,
) {
  let shots = 0,
    detected = 0,
    failed = 0;
  for (const [i, asset] of sources.entries()) {
    try {
      const scenes = await detectScenes(asset, signal, (percent) =>
        report(Math.floor((i * 100 + percent) / sources.length)),
      );
      framing.set(asset.id, scenes);
      shots += scenes.length;
      detected += scenes.filter((s) => s.center !== null).length;
    } catch {
      signal.throwIfAborted();
      failed++;
      framing.set(asset.id, []);
    }
  }
  if (!shots)
    return {
      skipped:
        "No scene analysis available. Kept the full frame. Run npm run setup:analysis in core.",
    };
  return (
    "Detected faces in " +
    detected +
    " of " +
    shots +
    " shot windows. Used relative mouth motion for group shots and preserved the full frame when a safe crop was unavailable." +
    (failed ? " Could not analyze " + failed + " sources." : "")
  );
}

// FFmpeg resets timestamps at input seek. Switch anchors on the source clock
// before applying speed changes, so manual cuts and pause removal stay aligned.
export function frameFilter(
  asset: Pick<Asset, "id" | "width" | "height">,
  framing: Framing,
  width: number,
  height: number,
  start: number,
  length: number,
  index: number,
) {
  const scale =
    "scale=" +
    width +
    ":" +
    height +
    ":out_color_matrix=bt709:out_range=tv:force_original_aspect_ratio=";
  const cover = scale + "increase,crop=" + width + ":" + height;
  const scenes = framing.get(asset.id);
  if (!scenes) return cover;
  const visible = (width * asset.height) / (height * asset.width);
  const shots = scenes.filter(
    (s, i) =>
      s.start < start + length && (scenes[i + 1]?.start ?? Infinity) > start,
  );
  // Bound FFmpeg expression size on rapid montages. Never cut out one
  // participant when several faces are too far apart for the portrait view.
  const unsafe = shots.filter(
    (s) => s.center === null || s.span > visible * 1.1,
  );
  const mixed =
    unsafe.length > 0 && unsafe.length < shots.length && shots.length <= 64;
  let full = "";
  if (!shots.length || shots.length > 64 || unsafe.length) {
    const bg = "bg" + index,
      fg = "fg" + index;
    full =
      "split=2[" +
      bg +
      "][" +
      fg +
      "];[" +
      bg +
      "]" +
      cover +
      ",gblur=sigma=24,eq=brightness=-0.18[blur" +
      index +
      "];[" +
      fg +
      "]" +
      scale +
      "decrease:force_divisible_by=2[fit" +
      index +
      "];[blur" +
      index +
      "][fit" +
      index +
      "]overlay=(W-w)/2:(H-h)/2:shortest=1";
    if (!mixed) return full;
  }
  const x = shots.map((s) =>
    Math.min(1 - visible / 2, Math.max(visible / 2, s.center ?? 0.5)),
  );
  let position = x[0].toFixed(5);
  for (let i = 1; i < shots.length; i++) {
    const delta = x[i] - x[i - 1];
    position +=
      (delta >= 0 ? "+" : "") +
      delta.toFixed(5) +
      "*gte(t," +
      (shots[i].start - start - 0.0001).toFixed(5) +
      ")";
  }
  const crop = cover + ":x='clip(iw*(" + position + ")-ow/2,0,iw-ow)'";
  if (!mixed) return crop;
  const windows = unsafe
    .map(
      (s) =>
        "between(t," +
        Math.max(0, s.start - start) +
        "," +
        ((shots[shots.indexOf(s) + 1]?.start ?? start + length) - start) +
        ")",
    )
    .join("+");
  return (
    "split=2[close" +
    index +
    "][wide" +
    index +
    "];[wide" +
    index +
    "]" +
    full +
    "[all" +
    index +
    "];[close" +
    index +
    "]" +
    crop +
    "[one" +
    index +
    "];[one" +
    index +
    "][all" +
    index +
    "]overlay=shortest=1:enable='" +
    windows +
    "'"
  );
}
