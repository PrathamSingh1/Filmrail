import type { Grade } from "./grading.js";
import type { Instruction } from "../validation/input.js";
import { cameraRequest, type Zoom } from "./motion.js";
import type { Composition } from "./style.js";
import { matchLength, requestedDuration } from "./timing.js";
import { planEffects } from "./effects.js";
export type Style = "cinematic" | "natural" | "mono" | "warm" | "cool";
export type Platform = "original" | "reels" | "shorts";

export function planEdits(
  prompts: string[],
  inferred: Style,
  reference?: { width: number; height: number; duration: number },
) {
  let style = inferred;
  let matchReference = !!reference;
  let bypassGrade = false,
    correctColor = false;
  let platform: Platform = "original";
  let captionWords: 1 | 2 = 2;
  let removeFillers = false;
  let uppercase = false,
    sfPro = false;
  let zoom: Zoom = "off",
    zoomPercent = 11,
    cycleSeconds = 8,
    impactPhrase = "";
  let aspect = reference ? reference.width / reference.height : 0;
  let limit = Infinity;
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
    if (/\bfillers?\b(?![ -](?:word[ -])?(?:cuts?|removal)\b)/.test(text)) {
      if (
        /\b(keep|preserve|retain|don't remove|do not remove)\b[^.\n]*\bfillers?\b/.test(
          text,
        )
      )
        removeFillers = false;
      else if (
        /\b(remove|cut|trim|delete|drop)\b[^.\n]*\bfillers?\b/.test(text)
      )
        removeFillers = true;
    }
    if (/\bsfx\b|sound effects?|whoosh/.test(text))
      sfx =
        !/(remove|no|disable|without) (the )?(sfx|sound effects?|whoosh)/.test(
          text,
        );
    if (/\bb[ -]?roll\b|\bcutaways?\b/.test(text))
      broll = !/(remove|no|without|disable) (the )?(b[ -]?roll|cutaways?)/.test(
        text,
      );
    const camera = cameraRequest(prompt, {
      zoom,
      zoomPercent,
      cycleSeconds,
      impactPhrase,
    });
    zoom = camera.zoom ?? zoom;
    impactPhrase = camera.impactPhrase ?? impactPhrase;
    zoomPercent = camera.zoomPercent ?? zoomPercent;
    cycleSeconds = camera.cycleSeconds ?? cycleSeconds;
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
    if (/all caps|all capital|upper[ -]?case|capital letters/.test(text))
      uppercase = true;
    if (/sentence case|lowercase|normal case|no all caps/.test(text))
      uppercase = false;
    if (/\bsf[ -]?(pro|display)\b/.test(text)) sfPro = true;
    if (/\barial\b/.test(text)) sfPro = false;
    if (
      /colou?r grad|grade|colou?r correct|white balance|cinematic|warm|cool|match (?:the )?reference/.test(
        text,
      )
    ) {
      correctColor = true;
      bypassGrade = false;
    }
    if (
      /no (?:colou?r )?grad|without (?:a |the )?(?:colou?r )?grad|original colou?rs?|remove (?:the )?(?:colou?r )?grad/.test(
        text,
      )
    )
      bypassGrade = true;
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
    if (
      /fast.paced/.test(text) ||
      (/faster|speed up/.test(text) && !/zoom|camera/.test(text))
    )
      speed = 1.3;
    if (
      /slow/.test(text) &&
      (!/zoom|push[ -]?in|pull[ -]?out/.test(text) ||
        /slow motion|slow down (the )?(video|footage)/.test(text))
    )
      speed = 0.75;
    if (/normal speed/.test(text)) speed = 1;
    if (reference && matchLength(text)) limit = reference.duration;
    limit = requestedDuration(text) ?? limit;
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
    composition: undefined as Composition | undefined,
    focus: undefined as Instruction["options"]["marks"],
    effects: planEffects(prompts),
    style,
    matchReference,
    broll,
    sfx,
    inserts: [] as { id: string; start: number; duration: number }[],
    grades: new Map<string, Grade>(),
    bypassGrade,
    correctColor,
    referenceCuts: [] as number[],
    platform,
    captionWords,
    uppercase,
    sfPro,
    zoom,
    zoomPercent,
    cycleSeconds,
    impactPhrase,
    hits: [] as number[],
    aspect,
    limit,
    speed,
    removePauses,
    removeFillers,
    mute,
    clean,
    captions,
    fade,
    reverse,
    title,
  };
}
export type Plan = ReturnType<typeof planEdits>;
