import type { Word } from "./captions.js";
import type { Plan } from "./planner.js";

export type Zoom = "off" | "in" | "out" | "impact";

const normalize = (text: string) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "");

export function impactTimes(words: Word[], phrase: string) {
  const tokens = words.map((w) => normalize(w.text));
  const target = normalize(phrase).trim().split(/\s+/);
  const candidates = words
    .map((word, i) => {
      const exact = phrase && target.every((part, n) => part === tokens[i + n]);
      const pause = (words[i + 1]?.start ?? word.end) - word.end;
      const score = phrase
        ? exact
          ? 100
          : 0
        : (/[!?]$/.test(word.text) ? 3 : 0) +
          (/[.]$/.test(word.text) || pause > 0.45 ? 1 : 0) +
          (/^(never|always|secret|important|finally|remember|truth|changed|biggest|key|stop|only|\d+)$/.test(
            tokens[i],
          )
            ? 3
            : 0);
      return { time: word.start, score };
    })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score);
  const hits: number[] = [];
  for (const { time } of candidates) {
    if (hits.every((t) => Math.abs(t - time) >= 7)) hits.push(time);
    if (hits.length === 10) break;
  }
  return hits.sort((a, b) => a - b);
}

// Fractional source corners avoid the one-pixel stepping of integer crops.
// The camera is evaluated on the output clock, independent of dialogue speed.
export function cameraFilter(
  mode: Zoom,
  duration: number,
  hits: number[],
  effects?: Plan["effects"],
) {
  const release =
    effects?.release && effects.cue?.kind === "shutter"
      ? effects.cue.time
      : undefined;
  if (
    !effects?.drift &&
    release === undefined &&
    (mode === "off" || (mode === "impact" && !hits.length))
  )
    return "null";
  const frames = Math.max(1, Math.round(duration * 24) - 1);
  const ramp = "(1-cos(PI*min(1,on/" + frames + ")))/2";
  const ease =
    mode === "impact"
      ? hits
          .map(
            (time) =>
              "(1+cos(PI*min(1,abs(on-" + Math.round(time * 24) + ")/22)))/2",
          )
          .join("+")
      : mode === "in"
        ? ramp
        : "1-" + ramp;
  const inset = (mode === "impact" ? 0.028 : 0.024) * Math.min(1, duration / 2);
  let k = effects?.drift
    ? "0.009*(1-cos(2*PI*on/288))"
    : mode === "off" ||
        (mode === "impact" && !hits.length) ||
        (release !== undefined && mode === "out")
      ? "0"
      : inset + "*(" + ease + ")";
  if (release !== undefined) {
    const start = Math.round(release * 24);
    k +=
      "+0.045*between(on," +
      start +
      "," +
      (start + 14) +
      ")*pow(1-(on-" +
      start +
      ")/14,3)";
  }
  const left = "W*(" + k + ")",
    top = "H*(" + k + ")";
  return (
    "perspective=" +
    [left, top, "W-" + left, top, left, "H-" + top, "W-" + left, "H-" + top]
      .map((value) => "'" + value + "'")
      .join(":") +
    ":eval=frame:interpolation=cubic"
  );
}
