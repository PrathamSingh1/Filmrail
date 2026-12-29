import type { Instruction } from "../validation/input.js";
import type { Clip } from "./render.js";
import type { Platform } from "./planner.js";

export type Word = { text: string; start: number; end: number };
export function parseSubtitles(source: string) {
  const words: Word[] = [];
  const seconds = (time: string) =>
    time
      .replace(",", ".")
      .split(":")
      .reduce((total, s) => total * 60 + Number(s), 0);
  for (const cue of source.replaceAll("\r", "").split(/\n\s*\n/)) {
    const match = cue.match(
      /^((?:\d{2}:)?\d{2}:\d{2}[,.]\d{3})\s+-->\s+((?:\d{2}:)?\d{2}:\d{2}[,.]\d{3})[^\n]*\n([\s\S]+)/m,
    );
    if (!match) continue;
    const start = seconds(match[1]),
      end = seconds(match[2]);
    if (end <= start || end > 3601) continue;
    const tokens = match[3]
      .replace(/<[^>]*>/g, "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const width = (end - start) / tokens.length;
    tokens.forEach((text, i) =>
      words.push({
        text,
        start: start + i * width,
        end: start + (i + 1) * width,
      }),
    );
  }
  return words.sort((a, b) => a.start - b.start);
}

export function mapDialogue(
  clips: Clip[],
  speed: number,
  transcripts: Map<string, Word[]>,
) {
  // A split can bisect a word. Keep the longer portion once, or
  // merge both when the original pieces are still adjacent in the edit.
  const mapped = new Map<Word, Word>();
  for (const clip of clips) {
    for (const word of transcripts.get(clip.assetId) ?? []) {
      const start = Math.max(0, (word.start - clip.start) / speed);
      const end = Math.min(clip.duration, (word.end - clip.start) / speed);
      if (end - start < 0.001) continue;
      const cue = {
        text: word.text,
        start: clip.offset + start,
        end: clip.offset + end,
      };
      const previous = mapped.get(word);
      if (previous && Math.abs(previous.end - cue.start) < 0.001)
        previous.end = cue.end;
      else if (!previous || end - start > previous.end - previous.start)
        mapped.set(word, cue);
    }
  }
  return [...mapped.values()].sort((a, b) => a.start - b.start);
}

export function captionCues(words: Word[], limit: 1 | 2, duration: number) {
  const cues: Word[] = [];
  for (let i = 0; i < words.length; i++) {
    const first = words[i],
      second = words[i + 1];
    let last = first;
    if (
      limit === 2 &&
      second &&
      second.start - first.end < 0.32 &&
      !/[.!?,;:]$/.test(first.text) &&
      first.text.length + second.text.length < 19
    )
      last = words[++i];
    const end = Math.min(
      duration,
      words[i + 1]?.start ?? duration,
      Math.max(last.end + 0.07, first.start + 0.36),
    );
    if (end > first.start)
      cues.push({
        start: first.start,
        end,
        text: last === first ? first.text : first.text + " " + last.text,
      });
  }
  return cues;
}

// Fractions of the canvas, with extra inset for the lower-right controls.
export const zones = {
  reels: { left: 0.21, right: 0.21, top: 0.14, bottom: 0.39 },
  shorts: { left: 0.05, right: 0.18, top: 0.15, bottom: 0.35 },
  original: { left: 0.08, right: 0.08, top: 0.08, bottom: 0.12 },
};

function clock(seconds: number) {
  const ticks = Math.round(seconds * 100);
  return (
    [
      Math.floor(ticks / 360000),
      String(Math.floor(ticks / 6000) % 60).padStart(2, "0"),
      String(Math.floor(ticks / 100) % 60).padStart(2, "0"),
    ].join(":") +
    "." +
    String(ticks % 100).padStart(2, "0")
  );
}

export function captionTrack(
  cues: Word[],
  platform: Platform,
  aspect: number,
  sfPro = false,
  brand?: Instruction["options"]["brand"],
) {
  const width = 1080,
    height = Math.round(width / aspect);
  const zone = zones[platform];
  const available = width * (1 - zone.left - zone.right);
  const x = Math.round((width * (1 + zone.left - zone.right)) / 2);
  const y = Math.round(height * (1 - zone.bottom - 0.015));
  const base = Math.min(72, Math.round(height * 0.067));
  return (
    [
      "[Script Info]",
      "ScriptType: v4.00+",
      "PlayResX: " + width,
      "PlayResY: " + height,
      "WrapStyle: 2",
      "ScaledBorderAndShadow: yes",
      "[V4+ Styles]",
      "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
      "Style: Caption," +
        (brand?.font ?? (sfPro ? "SF Pro Display" : "Arial")) +
        "," +
        base +
        ",&H00" +
        (brand?.color.slice(1).match(/../g)?.reverse().join("") ?? "FFFFFF") +
        ",&H00FFFFFF,&H00101010,&H66000000,-1,0,0,0,100,100,0,0,1," +
        Math.max(2, Math.round(base * 0.06)) +
        ",1,2,0,0,0,1",
      "[Events]",
      "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
      ...cues.map((cue) => {
        const text = cue.text.replace(/[{}\\\r\n]/g, "");
        const size = Math.min(
          base,
          Math.floor((available - 16) / Math.max(1, text.length * 0.87)),
        );
        return (
          "Dialogue: 0," +
          clock(cue.start) +
          "," +
          clock(cue.end) +
          ",Caption,,0,0,0,,{\\pos(" +
          x +
          "," +
          y +
          ")\\fs" +
          size +
          "}" +
          text
        );
      }),
    ].join("\n") + "\n"
  );
}
