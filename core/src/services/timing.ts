import { z } from "zod";
import type { Run } from "../generated/prisma/client.js";
import { editOptions, type Instruction } from "../validation/input.js";
import type { Clip } from "./render.js";

const seconds = /(\d+(?:\.\d+)?)\s*[- ]?(?:seconds?|secs?|s)\b/g;

// A timestamp or the duration of an effect never sets the output length.
export function requestedDuration(prompt: string) {
  const text = prompt.toLowerCase().replace(/["“][^"”]*["”]/g, "");
  if (/\b(full length|untrim|restore (the )?(full|whole) video)\b/.test(text))
    return Infinity;
  for (const match of text.matchAll(seconds)) {
    const before = text.slice(0, match.index).trimEnd();
    const after = text.slice(match.index + match[0].length).trimStart();
    if (
      /(?:\d:|[\d.-])$/.test(before) ||
      /\b(?:do not|don't|never|without) (?:trim|cut|shorten|limit|reduce)\b[^.,;\n]*$/.test(
        before,
      ) ||
      /^(transition|shutter|fade|sound|zoom|flash|intro|outro|pause|delay|overlay|title|effect)\b/.test(
        after,
      )
    )
      continue;
    const explicit =
      /\b(?:trim|shorten|cut|limit|reduce|make|keep)(?: (?:it|this|the|my|final|video|edit|clip|output|runtime|length|duration|first|only|to|at most|under|exactly|a)){0,5}$/.test(
        before,
      ) ||
      (/\b(?:video length|total length|runtime|duration|output length)\s*(?:of|to|:|=)?$/.test(
        before,
      ) &&
        !/\b(?:effect|transition|fade|zoom|intro|outro|shutter|flash|sound) duration/.test(
          before,
        )) ||
      (/^(?:long|total|video|reel|shorts?|edit|clip)\b/.test(after) &&
        !/\b(?:at|on|from|after|before)(?: the)?$/.test(before)) ||
      ((!before || /[,;\n]\s*$/.test(text.slice(0, match.index))) &&
        /^[.!]?$/.test(after));
    if (explicit) {
      const length = Number(match[1]);
      if (length < 0.1 || length > 3600)
        throw Error(
          "Choose an output length between 0.1 seconds and one hour.",
        );
      return length;
    }
  }
}

export function matchLength(text: string) {
  return (
    /\b(?:match|same as|use) (?:the |my )?reference(?: video)?(?:'s)? (?:length|runtime|duration)\b|\bsame (?:length|duration) as (?:the |my )?reference\b/i.test(
      text,
    ) &&
    !/(?:don't|do not|never|without|avoid) (?:match(?:ing)?|use|using)\b/i.test(
      text,
    ) &&
    !/\b(?:not|without) (?:the |my )?reference (?:length|duration)\b/i.test(
      text,
    )
  );
}
export function changesTimeline(prompt: string) {
  if (matchLength(prompt) || requestedDuration(prompt) !== undefined)
    return true;
  prompt = prompt.replace(/\bspeed up (?:the |my )?(?:camera|zoom)/gi, "");
  return /\b(?:silences?|pauses?|dead air|fillers?|reverse|reorder|reset to automatic cuts|b[ -]?roll|cutaways?|trim|shorten|speed up|slow motion|normal speed|playback speed|speed (?:of )?(?:the )?(?:clip|video|footage)|slow down (?:the )?(?:clip|video|footage)|\d+(?:\.\d+)?x speed)\b/i.test(
    prompt,
  );
}

const ranges = z
  .array(
    z.object({
      assetId: z.string(),
      start: z.number().nonnegative(),
      end: z.number().positive(),
      duration: z.number().positive(),
      offset: z.number().nonnegative(),
    }),
  )
  .min(1)
  .max(120);

type Prior = Pick<
  Run,
  "id" | "prompt" | "sourceIds" | "referenceId" | "options" | "timeline"
>;
export function previousCut(
  history: Prior[],
  current: Pick<
    Instruction,
    "prompt" | "sourceIds" | "referenceId" | "options"
  >,
) {
  if (changesTimeline(current.prompt)) return;
  for (const prior of history) {
    if (prior.sourceIds.join() !== current.sourceIds.join()) return;
    const options = editOptions.safeParse(prior.options ?? {});
    if (
      !options.success ||
      JSON.stringify(options.data.ranges) !==
        JSON.stringify(current.options.ranges)
    )
      return;
    const parsed = ranges.safeParse(prior.timeline);
    if (!parsed.success) return;
    const clips = parsed.data;
    // Recover edits made by the old parser which clamped "at 0 sec" to 250 ms.
    if (
      clips.length === 1 &&
      clips[0].duration === 0.25 &&
      !options.data.ranges &&
      /\b0(?:\.0+)?\s*(?:s|secs?|seconds?)\b/i.test(prior.prompt) &&
      requestedDuration(prior.prompt) === undefined
    )
      continue;
    const speed = (clips[0].end - clips[0].start) / clips[0].duration;
    if (speed < 0.49999 || speed > 2.00001) return;
    return { clips, speed: Math.round(speed * 1e8) / 1e8, prior };
  }
}

export function timelineDuration(clips: Clip[]) {
  let length = 0;
  for (const clip of clips) {
    if (
      !Number.isFinite(clip.offset) ||
      Math.abs(clip.offset - length) > 0.001 ||
      !Number.isFinite(clip.duration) ||
      clip.duration <= 0
    )
      throw Error("Invalid clip timing. The previous version is unchanged.");
    length += clip.duration;
  }
  if (length < 0.1 || length > 3600.001)
    throw Error("The edit must last between 0.1 seconds and one hour.");
  return length;
}
