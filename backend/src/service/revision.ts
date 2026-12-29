import { readFile } from "node:fs/promises";
import { z } from "zod";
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

const profile = z
  .strictObject({
    grade: z.enum(["natural", "cinematic", "warm", "cool", "mono"]),
    min: z.number().min(0).max(35),
    max: z.number().min(0).max(35),
    cycle: z.number().min(2).max(30),
    fade: z.boolean(),
    sfx: z.boolean(),
    words: z.union([z.literal(1), z.literal(2)]),
    clean: z.boolean(),
  })
  .refine((p) => p.min <= p.max);

export async function applyStyle(
  plan: Plan,
  { pace, effects }: NonNullable<Options["stylePad"]>,
) {
  const section =
    Math.abs(pace - 0.5) < 0.12 && Math.abs(effects - 0.5) < 0.12
      ? "balanced"
      : effects > 0.5
        ? pace > 0.5
          ? "hype"
          : "cinematic"
        : pace > 0.5
          ? "jump-cut-vlog"
          : "podcast";
  const path = "style-skills/" + section + "/SKILL.md";
  let skill: z.infer<typeof profile>;
  try {
    const text = await readFile(path, "utf8");
    skill = profile.parse(JSON.parse(text.split("```json")[1].split("```")[0]));
  } catch {
    throw Error(
      "Check the editing settings in backend/" +
        path +
        ". The previous version is unchanged.",
    );
  }
  const amount =
    section === "balanced"
      ? (effects - 0.38) / 0.24
      : effects > 0.5
        ? 2 * effects - 1
        : 2 * effects;
  plan.cycleSeconds = Number(
    Math.min(30, skill.cycle + (1 - pace) * 4).toFixed(2),
  );
  const depth = skill.min + amount * (skill.max - skill.min);
  plan.zoomPercent = Math.max(2, Math.round(depth));
  plan.zoom = depth < 1 ? "off" : "cycle";
  plan.matchReference = false;
  plan.style = skill.grade;
  plan.fade = skill.fade;
  plan.sfx = skill.sfx;
  plan.captionWords = skill.words;
  plan.clean = skill.clean;
  return section;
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
