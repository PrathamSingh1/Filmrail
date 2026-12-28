import { useEffect, useRef, useState, type RefObject } from "react";
import { StepBack, StepForward } from "lucide-react";
import { timecode } from "../lib/playback";

export function Scrubber({
  player,
}: {
  player: RefObject<HTMLVideoElement | null>;
}) {
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const resume = useRef(false);
  useEffect(() => {
    const video = player.current;
    if (!video) return;
    const update = () => setPosition(video.currentTime);
    const measure = () =>
      setDuration(Number.isFinite(video.duration) ? video.duration : 0);
    measure();
    update();
    video.addEventListener("durationchange", measure);
    video.addEventListener("timeupdate", update);
    video.addEventListener("seeked", update);
    return () => {
      video.removeEventListener("durationchange", measure);
      video.removeEventListener("timeupdate", update);
      video.removeEventListener("seeked", update);
    };
  }, [player]);
  function seek(t: number) {
    const video = player.current;
    if (!video || !duration) return;
    video.pause();
    video.currentTime = Math.max(0, Math.min(t, duration));
    setPosition(video.currentTime);
  }
  function release() {
    if (resume.current) void player.current?.play().catch(() => {});
    resume.current = false;
  }
  return (
    <div className="scrubber">
      <time>{timecode(position)}</time>
      <button
        className="icon"
        title="Back one frame"
        disabled={!duration || position <= 0}
        onClick={() => seek(position - 1 / 24)}
      >
        <StepBack />
      </button>
      <input
        type="range"
        min={0}
        max={duration}
        step="any"
        disabled={!duration}
        value={position}
        aria-label="Edit playhead"
        aria-valuetext={timecode(position) + " of " + timecode(duration)}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          resume.current = player.current?.paused === false;
          player.current?.pause();
        }}
        onLostPointerCapture={release}
        onChange={(e) => seek(e.currentTarget.valueAsNumber)}
        onKeyDown={(e) => {
          const steps: Record<string, number> = {
            ArrowLeft: -1 / 24,
            ArrowDown: -1 / 24,
            ArrowRight: 1 / 24,
            ArrowUp: 1 / 24,
            PageUp: 5,
            PageDown: -5,
          };
          const target =
            e.key === "Home"
              ? 0
              : e.key === "End"
                ? duration
                : steps[e.key] !== undefined
                  ? position + steps[e.key]
                  : null;
          if (target !== null) {
            e.preventDefault();
            seek(target);
          }
        }}
      />
      <button
        className="icon"
        title="Forward one frame"
        disabled={!duration || position >= duration}
        onClick={() => seek(position + 1 / 24)}
      >
        <StepForward />
      </button>
      <time>{timecode(duration)}</time>
    </div>
  );
}
