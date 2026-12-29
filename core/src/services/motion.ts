import type { Word } from "./captions.js";
import type { Plan } from "./planner.js";

export type Zoom = "off" | "in" | "out" | "impact" | "cycle";
type Camera = {
  zoom: Zoom;
  zoomPercent: number;
  cycleSeconds: number;
  impactPhrase: string;
};

export function cameraRequest(
  prompt: string,
  previous: Camera,
): Partial<Camera> {
  const text = prompt.toLowerCase().replace(/["“][^"”]*["”]/g, "");
  const explicit =
    /\b(?:zoom\w*|push[ -]?in|pull[ -]?out|punch[ -]?in|camera motion)\b/.test(
      text,
    );
  if (
    !explicit &&
    (previous.zoom === "off" ||
      /\b(?:music|voice|sound|audio|grade|colou?r|captions?|light|effects?|transition)\b/.test(
        text,
      ))
  )
    return {};
  if (
    /\b(?:no|disable|remove|without|stop|turn off) (?:the |all )?(?:zoom|camera motion)|zoom off/.test(
      text,
    )
  )
    return { zoom: "off", impactPhrase: "" };

  const change: Partial<Camera> = {};
  const phrase = prompt.match(
    /(?:on|when (?:i|they) say|line)\s*[: ]*\s*["“]([^"”]+)["”]/i,
  )?.[1];
  if (explicit) {
    const inward = /zoom(?:ing)?[ -]?ins?\b|push[ -]?in/.test(text);
    const outward = /zoom(?:ing)?[ -]?outs?\b|pull[ -]?out/.test(text);
    const both =
      (inward && outward) ||
      /\b(in and out|in & out|out and in|in\/out|alternating|repeating|back and forth)\b/.test(
        text,
      );
    if (
      phrase ||
      /\b(impact|emphasis|punch|key (line|word)|important)\b/.test(text)
    )
      change.zoom = "impact";
    else if (both) change.zoom = "cycle";
    else if (outward && !(previous.zoom === "cycle" && /shutter/.test(text)))
      change.zoom = "out";
    else if (inward || previous.zoom === "off") change.zoom = "in";
    if (phrase || (change.zoom && change.zoom !== "impact"))
      change.impactPhrase = phrase ?? "";
  }

  const percent = text.match(/(\d+(?:\.\d+)?)\s*%/);
  const period = text.match(
    /(?:every|cycle (?:of|in)|over)\s*(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|s)\b/,
  );
  if (percent && explicit)
    change.zoomPercent = Math.max(2, Math.min(35, Number(percent[1])));
  else if (
    /\b(less intense|too intense|too strong|weaker|tone (?:it |them )?down|less visible|less zoom)\b/.test(
      text,
    )
  )
    change.zoomPercent = Math.max(3, previous.zoomPercent - 6);
  else if (
    /\b(more intense|even stronger|stronger|more visible|too subtle|more pronounced|barely visible|increase|more zoom)\b/.test(
      text,
    )
  )
    change.zoomPercent = Math.min(35, Math.max(14, previous.zoomPercent + 7));
  else if (
    /\b(intense|intensify|strong|aggressive|powerful|pronounced|dramatic|bold)\b/.test(
      text,
    )
  )
    change.zoomPercent = 24;
  else if (/\b(dynamic|noticeable|visible)\b/.test(text))
    change.zoomPercent = 17;
  else if (/\b(subtle|gentle|soft|slight)\b/.test(text)) change.zoomPercent = 6;

  if (period && explicit)
    change.cycleSeconds = Math.max(2, Math.min(30, Number(period[1])));
  else if (/\bfaster\b|speed up/.test(text))
    change.cycleSeconds = Math.max(2, previous.cycleSeconds - 2);
  else if (/\bslower\b|slow down/.test(text))
    change.cycleSeconds = Math.min(30, previous.cycleSeconds + 2);
  else if (change.zoomPercent !== undefined)
    change.cycleSeconds =
      change.zoomPercent >= 22 ? 5 : change.zoomPercent >= 14 ? 7 : 10;
  return change;
}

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
  zoomPercent = 11,
  cycleSeconds = 8,
  focus?: Plan["focus"],
) {
  const release =
    effects?.release && effects.cue?.kind === "shutter"
      ? effects.cue.time
      : undefined;
  if (
    release === undefined &&
    (mode === "off" || (mode === "impact" && !hits.length))
  )
    return "null";
  // A repeating cycle returns to its first pose on the next boundary.
  // Subtracting a frame per repetition would shift later peaks.
  const frames = Math.min(
    Math.max(1, Math.round(duration * 24) - 1),
    cycleSeconds * 24,
  );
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
  // Perspective crops both edges. Convert the requested enlargement to
  // a per-side inset so a 24% zoom produces 1.24x magnification.
  const inset = (zoomPercent / (2 * (100 + zoomPercent))).toFixed(7);
  let k =
    mode === "cycle"
      ? inset + "*(1-cos(2*PI*on/" + frames + "))/2"
      : mode === "off" ||
          (mode === "impact" && !hits.length) ||
          (release !== undefined && mode === "out")
        ? "0"
        : inset + "*(" + ease + ")";
  if (release !== undefined) {
    const start = Math.round(release * 24);
    k +=
      "+" +
      (mode === "out" ? inset : "0.045") +
      "*between(on," +
      start +
      "," +
      (start + 14) +
      ")*pow(1-(on-" +
      start +
      ")/14,3)";
  }
  if (mode === "impact" && focus?.length) {
    // Animate into the selected point or box, hold through a range, then release.
    const edges = ["W", "H", "W", "H"].map((axis, index) => {
      const terms = focus.map((m) => {
        const start = Math.round(m.time * 24),
          end = Math.round((m.end ?? m.time) * 24);
        const center =
          index % 2
            ? (m.y ?? 0.5) + (m.height ?? 0) / 2
            : (m.x ?? 0.5) + (m.width ?? 0) / 2;
        const weight = Math.max(0, Math.min(1, center));
        return (
          (Number(inset) * 2 * (index < 2 ? weight : 1 - weight)).toFixed(6) +
          "*(1+cos(PI*min(1,max(" +
          start +
          "-on,on-" +
          end +
          ")/16)))/2"
        );
      });
      return axis + "*min(0.26," + terms.join("+") + ")";
    });
    const [x, y, r, b] = edges;
    return (
      "perspective=" +
      [x, y, "W-" + r, y, x, "H-" + b, "W-" + r, "H-" + b]
        .map((e) => "'" + e + "'")
        .join(":") +
      ":eval=frame:interpolation=cubic"
    );
  }
  const left = "W*min(0.13," + k + ")",
    top = "H*min(0.13," + k + ")";
  return (
    "perspective=" +
    [left, top, "W-" + left, top, left, "H-" + top, "W-" + left, "H-" + top]
      .map((value) => "'" + value + "'")
      .join(":") +
    ":eval=frame:interpolation=cubic"
  );
}
