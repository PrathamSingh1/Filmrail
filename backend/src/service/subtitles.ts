import { readFile, writeFile } from "node:fs/promises";
import { file, input, runTool } from "../lib/media.js";
import { mapDialogue, parseSubtitles, type Word } from "./captions.js";
import type { Clip } from "./render.js";
import { transcribeSpeech } from "./analysis.js";

type Track = {
  index: number;
  codec_name: string;
  disposition: { default: number; forced: number };
};

const textCodecs = new Set([
  "mov_text",
  "subrip",
  "webvtt",
  "ass",
  "ssa",
  "text",
  "microdvd",
  "sami",
]);

async function readSubtitleFile(path: string, signal: AbortSignal) {
  try {
    return await readFile(path, { encoding: "utf8", signal });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  }
}

export async function readSourceWords(
  id: string,
  signal: AbortSignal,
): Promise<Word[]> {
  signal.throwIfAborted();
  // An explicit import takes precedence over both sidecars and embedded text.
  const imported = await readSubtitleFile(file(id, ".words.json"), signal);
  if (imported) return JSON.parse(imported);
  for (const suffix of [".srt", ".vtt"]) {
    const words = parseSubtitles(
      await readSubtitleFile(file(id, suffix), signal),
    );
    if (words.length) return words;
  }

  const source = input(file(id));
  const { output } = await runTool(
    "ffprobe",
    [
      "-v",
      "error",
      "-select_streams",
      "s",
      "-show_entries",
      "stream=index,codec_name:stream_disposition=default,forced",
      "-of",
      "json",
      ...source,
    ],
    signal,
  );
  const tracks: Track[] = JSON.parse(output.toString()).streams;
  const candidates = tracks
    .filter((t) => textCodecs.has(t.codec_name))
    .sort(
      (a, b) =>
        a.disposition.forced - b.disposition.forced ||
        b.disposition.default - a.disposition.default,
    );
  for (const track of candidates) {
    signal.throwIfAborted();
    try {
      const { output } = await runTool(
        "ffmpeg",
        [
          "-v",
          "error",
          ...source,
          "-map",
          "0:" + track.index,
          "-c:s",
          "srt",
          "-fs",
          "2097152",
          "-f",
          "srt",
          "pipe:1",
        ],
        signal,
      );
      if (output.length >= 2097152) continue;
      const words = parseSubtitles(output.toString());
      if (!words.length) continue;
      // A concurrent edit may already have saved this track.
      await writeFile(file(id, ".srt"), output, { flag: "wx" }).catch(
        (error) => {
          if (error.code !== "EEXIST")
            console.warn("Could not cache source subtitles.");
        },
      );
      return words;
    } catch {
      signal.throwIfAborted();
      // A corrupt subtitle track should not block the next one.
    }
  }
  return [];
}

// Use precise source word boundaries only. Imported cue times divide a
// sentence evenly, which is too imprecise for deleting audio.
export function cutFillers(
  clips: Clip[],
  speed: number,
  speech: Map<string, Word[]>,
) {
  const result: Clip[] = [];
  let removed = 0,
    offset = 0;
  for (const clip of clips) {
    let start = clip.start;
    const end = start + clip.duration * speed;
    const append = (until: number) => {
      const duration = (until - start) / speed;
      result.push({ assetId: clip.assetId, start, duration, offset });
      offset += duration;
    };
    for (const word of speech.get(clip.assetId) ?? []) {
      if (removed + clips.length >= 120 || word.start >= end) break;
      if (!/^(?:uh+|um+|erm+|uhm+)[,.!?]*$/i.test(word.text)) continue;
      if (word.end - word.start < 0.08 || word.end - word.start > 0.8) continue;
      if (word.end <= start || end - word.end < 0.15 * speed) continue;
      // Silence trimming may have already removed the start of this filler.
      if (word.start > start) {
        if (word.start - start < 0.15 * speed) continue;
        append(word.start);
      }
      start = word.end;
      removed++;
    }
    append(end);
  }
  return { clips: result, removed };
}

export async function alignSubtitles(
  clips: Clip[],
  speed: number,
  signal: AbortSignal,
  audio: { id: string; duration: number }[] = [],
  report: (percent: number) => void = () => {},
  removeFillers = false,
) {
  const sources = new Set(clips.map((c) => c.assetId));
  const transcripts = new Map<string, Word[]>();
  const speech = new Map<string, Word[]>();
  let checked = 0;
  for (const id of sources) {
    try {
      const words = await readSourceWords(id, signal);
      if (words.length) transcripts.set(id, words);
    } catch {
      signal.throwIfAborted();
      console.warn("Could not read source subtitles.");
    }
    const source = audio.find((asset) => asset.id === id);
    if (!transcripts.has(id) && source) {
      try {
        const words = await transcribeSpeech(source, signal, (percent) =>
          report(Math.floor((checked * 100 + percent) / sources.size)),
        );
        if (words.length) {
          transcripts.set(id, words);
          speech.set(id, words);
        }
      } catch {
        signal.throwIfAborted();
        throw Error(
          "Offline transcription failed. Run npm run setup:analysis in backend, then retry or import SRT from Media.",
        );
      }
    }
    checked++;
  }
  signal.throwIfAborted();
  const edit = removeFillers
    ? cutFillers(clips, speed, speech)
    : { clips, removed: 0 };
  return {
    ...edit,
    words: mapDialogue(edit.clips, speed, transcripts),
    missing: sources.size - transcripts.size,
    transcribed: speech.size,
  };
}

export function formatSrt(cues: Word[]) {
  const timestamp = (seconds: number) =>
    new Date(Math.round(seconds * 1000))
      .toISOString()
      .slice(11, 23)
      .replace(".", ",");
  return cues
    .map((cue, index) =>
      [
        index + 1,
        timestamp(cue.start) + " --> " + timestamp(cue.end),
        cue.text,
        "",
      ].join("\n"),
    )
    .join("\n");
}
