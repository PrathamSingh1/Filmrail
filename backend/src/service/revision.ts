import type { Instruction } from "../validation/input.js";
import type { Plan } from "./planner.js";

type Options = Instruction["options"];

// Old projects had linear history. Stop following that prefix at the first explicit branch.
export function editHistory<T extends { id: string; options: unknown }>(
  rows: T[],
  currentId: string,
) {
  const history: T[] = [];
  let target = currentId;
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (row.id !== target) continue;
    history.unshift(row);
    const parent = (row.options as { parentId?: string } | null)?.parentId;
    if (!parent && !i) return history;
    target = parent ?? rows[i - 1].id;
  }
  throw Error("The selected parent version is unavailable.");
}

export function applyStyle(
  plan: Plan,
  { pace, effects }: NonNullable<Options["stylePad"]>,
) {
  // Pacing changes the rhythm of camera moves and inserts, never the duration of speech.
  plan.cycleSeconds = Number((13 - pace * 10).toFixed(2));
  plan.zoomPercent = Math.round(3 + effects * 27);
  plan.zoom = effects < 0.05 ? "off" : "cycle";
  plan.matchReference = false;
  plan.style =
    effects > 0.55 ? (pace > 0.55 ? "warm" : "cinematic") : "natural";
  plan.fade = effects > 0.6 && pace < 0.45;
  plan.sfx = effects > 0.65 && pace > 0.5;
  plan.captionWords = pace > 0.62 ? 1 : 2;
}

export function placeInserts(
  assets: {
    id: string;
    name: string;
    duration: number;
    tags?: string[];
    distance?: number;
  }[],
  words: { text: string; start: number }[],
  duration: number,
  pace = 0.5,
) {
  const spacing = 9 - pace * 6;
  const count = Math.min(
    assets.length,
    Math.max(1, Math.floor(duration / spacing)),
  );
  const gap = duration / (count + 1);
  const normalize = (text: string) =>
    text
      .toLowerCase()
      .match(/[\p{L}\p{N}]{3,}/gu)
      ?.filter(
        (token) =>
          ![
            "the",
            "and",
            "for",
            "with",
            "this",
            "from",
            "video",
            "clip",
          ].includes(token),
      ) ?? [];
  const transcript = words.map((w) => ({
    time: w.start,
    tokens: normalize(w.text),
  }));
  const matches = assets
    .map((asset, index) => {
      const tags = normalize(
        [asset.name.replace(/\.[^.]+$/, ""), ...(asset.tags ?? [])].join(" "),
      );
      const hits = transcript.filter((w) =>
        w.tokens.some((t) => tags.includes(t)),
      );
      return { asset, index, hits };
    })
    .sort(
      (a, b) =>
        Number(!!b.hits.length) - Number(!!a.hits.length) ||
        (a.asset.distance ?? 0) +
          a.index * 0.15 -
          ((b.asset.distance ?? 0) + b.index * 0.15),
    );
  const used = new Set<number>();
  return matches
    .slice(0, count)
    .map(({ asset, hits }) => {
      const slot = (time: number) =>
        Math.max(1, Math.min(count, Math.round(time / gap)));
      const hit = hits.find((w) => !used.has(slot(w.time)));
      let position = hit ? slot(hit.time) : 1;
      while (used.has(position)) position++;
      used.add(position);
      const length = Math.min(asset.duration, 3.2 - 2 * pace, gap * 0.65);
      const center = position * gap;
      const start = hit
        ? Math.max(
            center - gap / 2,
            Math.min(hit.time, center + gap / 2 - length),
          )
        : center - length / 2;
      return {
        id: asset.id,
        name: asset.name,
        start,
        duration: length,
        matched:
          !!hit &&
          hit.time >= start - 0.25 &&
          hit.time <= start + length + 0.25,
      };
    })
    .sort((a, b) => a.start - b.start);
}
