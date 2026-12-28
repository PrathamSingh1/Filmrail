import type { Run } from "./studio";
type Timeline = NonNullable<Run["timeline"]>;
function sourceLength(clip: Timeline[number]) {
  return clip.end === undefined ? clip.duration : clip.end - clip.start;
}
export function locateSource(timeline: Timeline, time: number) {
  const index = timeline.findLastIndex((clip) => clip.offset <= time);
  const clip = timeline[index];
  if (!clip || clip.duration <= 0) return null;
  const fraction = Math.min(1, (time - clip.offset) / clip.duration);
  return {
    index,
    assetId: clip.assetId,
    time: clip.start + fraction * sourceLength(clip),
  };
}
// A source may occur more than once, or the playhead may sit in a removed pause.
export function locateEdit(
  timeline: Timeline,
  assetId: string,
  time: number,
  preferred = -1,
) {
  let best = Infinity,
    position = 0;
  timeline.forEach((clip, index) => {
    if (clip.assetId !== assetId) return;
    const length = sourceLength(clip);
    if (length <= 0) return;
    const delta = Math.min(length, Math.max(0, time - clip.start));
    const distance = Math.abs(time - clip.start - delta);
    if (distance < best || (distance === best && index === preferred)) {
      best = distance;
      position = clip.offset + (delta / length) * clip.duration;
    }
  });
  return position;
}
export function timecode(seconds: number) {
  const ticks = Math.max(0, Math.round(seconds * 100));
  const minutes = Math.floor(ticks / 6000);
  return (
    minutes +
    ":" +
    String(Math.floor(ticks / 100) % 60).padStart(2, "0") +
    "." +
    String(ticks % 100).padStart(2, "0")
  );
}
