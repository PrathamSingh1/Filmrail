import { env, pipeline } from "@huggingface/transformers";
import type { Instruction } from "../validation/input.js";
import type { Zoom } from "./motion.js";

env.cacheDir = ".cache/models";

const styles = {
  cinematic: "dramatic cinematic film trailer moody movie rich colors",
  warm: "warm sunny golden sunset orange nostalgic vintage tones",
  cool: "cold cool blue winter icy tones",
  mono: "black and white monochrome grayscale noir",
  natural: "simple clean natural neutral colors original footage",
};
const looks = Object.keys(styles) as (keyof typeof styles)[];
const loadEncoder = (name: Instruction["model"]) =>
  pipeline(
    "feature-extraction",
    name === "MiniLM" ? "Xenova/all-MiniLM-L6-v2" : "Xenova/bge-small-en-v1.5",
    { dtype: "q8" },
  );
const encoders = new Map<string, ReturnType<typeof loadEncoder>>();

export async function bestMatch(
  text: string,
  labels: string[],
  model: Instruction["model"],
) {
  if (!encoders.has(model)) encoders.set(model, loadEncoder(model));
  try {
    const encode = await encoders.get(model)!;
    const [prompt, ...vectors] = (
      await encode([text, ...labels], {
        pooling: "mean",
        normalize: true,
      })
    ).tolist() as number[][];
    const scores = vectors.map((vector) =>
      vector.reduce((sum, x, i) => sum + x * prompt[i], 0),
    );
    return scores.indexOf(Math.max(...scores));
  } catch {
    encoders.delete(model);
    throw new Error(
      "Local language model unavailable. Check the model download and retry.",
    );
  }
}

export async function predictStyle(text: string, model: Instruction["model"]) {
  return looks[await bestMatch(text, Object.values(styles), model)];
}
export type Platform = "original" | "reels" | "shorts";

export function planEdits(
  prompts: string[],
  inferred: keyof typeof styles,
  reference?: { width: number; height: number; duration: number },
) {
  let style = inferred;
  let matchReference = !!reference;
  let platform: Platform = "original";
  let captionWords: 1 | 2 = 2;
  let zoom: Zoom = "off",
    impactPhrase = "";
  let aspect = reference ? reference.width / reference.height : 0;
  let limit = reference?.duration ?? Infinity;
  let speed = 1,
    removePauses = false,
    mute = false,
    clean = false,
    captions = false,
    fade = false,
    reverse = false;
  let title = "";
  let broll = false;
  let sfx = false;
  for (const prompt of prompts) {
    const text = prompt.toLowerCase().replace(/["“][^"”]*["”]/g, "");
    if (/\bsfx\b|sound effects?|whoosh/.test(text))
      sfx =
        !/(remove|no|disable|without) (the )?(sfx|sound effects?|whoosh)/.test(
          text,
        );
    if (/\bb[ -]?roll\b|\bcutaways?\b/.test(text))
      broll = !/(remove|no|without|disable) (the )?(b[ -]?roll|cutaways?)/.test(
        text,
      );
    if (/zoom|push[ -]?in|pull[ -]?out|punch[ -]?in/.test(text)) {
      impactPhrase =
        prompt.match(
          /(?:on|when (?:i|they) say|line)\s*[: ]*\s*["“]([^"”]+)["”]/i,
        )?.[1] ?? "";
      if (
        /(?:no|disable|remove|without) (?:the |all )?(?:zoom|camera)|zoom off/.test(
          text,
        )
      )
        zoom = "off";
      else if (
        impactPhrase ||
        /impact|emphasis|punch|key (line|word)|important/.test(text)
      )
        zoom = "impact";
      else zoom = /zoom(?:ing)?[ -]?out|pull[ -]?out/.test(text) ? "out" : "in";
    }
    if (/\b(insta(?:gram)?|reels?)\b/.test(text)) platform = "reels";
    if (/\b(youtube|yt shorts?|shorts)\b/.test(text)) platform = "shorts";
    if (
      /\b(original (frame|format|aspect)|landscape|horizontal|16:9|widescreen|square|1:1)\b/.test(
        text,
      )
    ) {
      platform = "original";
      aspect = 0;
    }
    if (platform !== "original") aspect = 9 / 16;
    if (/\b(single|one|1)[ -]word\b/.test(text)) captionWords = 1;
    if (/\b(two|2)[ -]words?\b/.test(text)) captionWords = 2;
    if (/cinema|dramatic|movie|trailer/.test(text)) style = "cinematic";
    if (
      /cinema|dramatic|movie|trailer|warm|golden|vintage|cool|cold|icy|black\s*(and|&|\+)\s*white|noir|monochrome|gr[ae]yscale|original colou?r|natural|no grade|neutral/.test(
        text,
      )
    )
      matchReference = false;
    if (reference && /match (the )?reference (grade|colou?r)/.test(text))
      matchReference = true;
    if (/warm|golden|vintage/.test(text)) style = "warm";
    if (/cool|cold|icy/.test(text)) style = "cool";
    if (/black\s*(and|&|\+)\s*white|noir|monochrome|gr[ae]yscale/.test(text))
      style = "mono";
    if (/original colou?r|natural|no grade|neutral/.test(text))
      style = "natural";
    if (/vertical|portrait|reel|tiktok|9:16|shorts/.test(text)) aspect = 9 / 16;
    if (/landscape|horizontal|16:9|widescreen/.test(text)) aspect = 16 / 9;
    if (/square|1:1/.test(text)) aspect = 1;
    if (/faster|fast.paced|speed up/.test(text)) speed = 1.3;
    if (
      /slow/.test(text) &&
      (!/zoom|push[ -]?in|pull[ -]?out/.test(text) ||
        /slow motion|slow down (the )?(video|footage)/.test(text))
    )
      speed = 0.75;
    if (/normal speed/.test(text)) speed = 1;
    const seconds = text.match(
      /\b(\d{1,4}(?:\.\d+)?)\s*[- ]?(?:s|sec|secs|seconds?)\b/,
    );
    if (seconds) limit = Math.max(0.25, Number(seconds[1]));
    if (/full length|untrim/.test(text)) limit = Infinity;
    if (/silence|pauses|dead air|quiet parts/.test(text))
      removePauses = !/keep (the )?(silence|pauses)/.test(text);
    if (/clean|denoise|dialogue|normalize/.test(text)) clean = true;
    if (/mute|no audio|silent|remove sound(?! effects?)/.test(text))
      mute = !/unmute/.test(text);
    if (/captions?|subtitles?/.test(text))
      captions = !/(no|remove|without) (the )?(captions?|subtitles?)/.test(
        text,
      );
    if (/fade/.test(text)) fade = !/no fade/.test(text);
    if (/reverse (the )?(clip )?order/.test(text)) reverse = true;
    if (/original order/.test(text)) reverse = false;
    title =
      prompt.match(
        /(?:title|text)(?:\s+(?:saying|reading|called))?[:\s]+["“]([^"”]{1,80})["”]/i,
      )?.[1] ?? title;
    if (/remove (the )?title|no title/.test(text)) title = "";
  }
  return {
    style,
    matchReference,
    broll,
    sfx,
    inserts: [] as { id: string; start: number; duration: number }[],
    gradeFilter: "",
    referenceCuts: [] as number[],
    platform,
    captionWords,
    zoom,
    impactPhrase,
    hits: [] as number[],
    aspect,
    limit,
    speed,
    removePauses,
    mute,
    clean,
    captions,
    fade,
    reverse,
    title,
  };
}
export type Plan = ReturnType<typeof planEdits>;
