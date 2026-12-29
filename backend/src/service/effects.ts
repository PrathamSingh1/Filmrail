function effectTime(text: string) {
  const clock = text.match(/\b(?:(\d{1,2}):)?(\d{1,2}):([0-5]\d(?:\.\d+)?)\b/);
  if (clock)
    return (
      Number(clock[1] ?? 0) * 3600 + Number(clock[2]) * 60 + Number(clock[3])
    );
  const seconds = text.match(
    /\b(?:at|on|from)\s+(?:the\s+)?(\d+(?:\.\d+)?)(?:st|nd|rd|th)?\s*(?:sec(?:ond)?s?|s)\b/,
  );
  if (seconds) return Number(seconds[1]);
  if (
    /\b(?:start|opening|beginning|intro|first frame|0(?:th)?\s*sec(?:onds?)?)\b/.test(
      text,
    )
  )
    return 0;
}

// Keep precise cue placement out of the model's general SFX toggle.
export function planEffects(prompts: string[]) {
  let cue: { time: number; kind: "shutter" | "sweep" } | null | undefined;
  let flash = false,
    release = false,
    drift = false;
  for (const prompt of prompts) {
    const text = prompt.toLowerCase().replace(/["“][^"”]*["”]/g, "");
    if (/\bflash\b/.test(text))
      flash = !/\b(?:no|without|remove|disable) (?:the )?flash\b/.test(text);
    if (
      /zoom[ -]?in\b.*zoom[ -]?out|zoom in and out|zoom[ -]?out\b.*zoom[ -]?in/.test(
        text,
      )
    )
      drift = true;
    if (
      /\b(no|disable|remove|without) (?:the |all )?(?:zoom|camera motion)|zoom off/.test(
        text,
      )
    ) {
      drift = false;
      release = false;
    }
    for (const line of text.split(/[\n;]|[.!?]\s+/)) {
      if (
        !/\b(?:shutter|sfx|sound effects?|transition sound|whoosh|sweep)\b/.test(
          line,
        )
      )
        continue;
      const time = effectTime(line);
      const shutter = /\bshutter\b/.test(line);
      if (
        /\b(?:remove|disable|no|without|turn off) (?:the |all )?(?:camera )?(?:shutter|sfx|sound effects?|transition sound|whoosh|sweep)\b/.test(
          line,
        )
      ) {
        cue = null;
      } else if (shutter || time !== undefined) {
        cue = { time: time ?? 0, kind: shutter ? "shutter" : "sweep" };
        if (shutter && /zoom[ -]?out/.test(line)) release = true;
      } else if (/every (cut|transition)|all (cuts|transitions)/.test(line))
        cue = undefined;
    }
  }
  return { cue, flash, release, drift };
}

// One mechanical shutter release. Two short noise bursts model the curtains,
// with a quieter low body resonance. The dry dialogue remains the mix clock.
export function shutterFilter(time: number) {
  const envelope = "exp(-120*t)+if(gte(t,0.067),0.72*exp(-85*(t-0.067)),0)";
  return (
    "anoisesrc=color=white:duration=0.19:amplitude=1:sample_rate=48000:seed=71," +
    "highpass=f=600,lowpass=f=7500," +
    "aeval='(0.65*val(0)+0.16*sin(2*PI*225*t))*(" +
    envelope +
    ")'," +
    "adelay=" +
    Math.round(time * 1000) +
    ":all=1"
  );
}
