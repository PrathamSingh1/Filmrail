import {
  useEffect,
  useRef,
  useState,
  type RefObject,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  Sparkle,
  CircleDot,
  SquareDashed,
  MoveHorizontal,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
} from "lucide-react";
import { clock, type Mark } from "../lib/studio";
const tools = [
  ["Auto", Sparkle],
  ["Point", CircleDot],
  ["Rectangle", SquareDashed],
  ["Time", MoveHorizontal],
] as const;
type Tool = (typeof tools)[number][0];
type Player = RefObject<HTMLVideoElement | null>;
const fraction = (x: number) => Math.min(1, Math.max(0, x));
function position(e: PointerEvent) {
  const box = e.currentTarget.getBoundingClientRect();
  return {
    x: fraction((e.clientX - box.left) / box.width),
    y: fraction((e.clientY - box.top) / box.height),
  };
}

function Frames({ player }: { player: Player }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const source = player.current!;
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "metadata";
    let i = 0;
    function sample() {
      if (i < 12 && video.duration)
        video.currentTime = (video.duration * (i + 0.5)) / 12;
    }
    video.onloadedmetadata = sample;
    video.onseeked = () => {
      const ctx = ref.current?.getContext("2d");
      if (!ctx) return;
      const ratio = video.videoWidth / video.videoHeight;
      const w = Math.min(video.videoWidth, video.videoHeight),
        h = ratio > 1 ? w : video.videoWidth;
      ctx.drawImage(
        video,
        (video.videoWidth - w) / 2,
        (video.videoHeight - h) / 2,
        w,
        h,
        i * 80,
        0,
        80,
        80,
      );
      i++;
      sample();
    };
    video.src = source.src;
    return () => {
      video.onloadedmetadata = video.onseeked = null;
      video.removeAttribute("src");
      video.load();
    };
  }, [player]);
  return <canvas ref={ref} width="960" height="80" aria-hidden />;
}

export function Review({
  readOnly = false,
  player,
  marks,
  mark,
  children,
}: {
  readOnly?: boolean;
  player: Player;
  marks: Mark[];
  mark: (m: Mark) => void;
  children: ReactNode;
}) {
  const [tool, setTool] = useState<Tool>("Auto");
  const [playing, setPlaying] = useState(false),
    [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1),
    [time, setTime] = useState(0),
    [duration, setDuration] = useState(0);
  const [ratio, setRatio] = useState(16 / 9);
  const start = useRef<{ x: number; y: number } | null>(null),
    range = useRef<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const v = player.current!;
    const sync = () => {
      setPlaying(!v.paused);
      setTime(v.currentTime);
      setDuration(v.duration || 0);
      setRatio(v.videoWidth / v.videoHeight || 16 / 9);
      setMuted(v.muted);
    };
    const events = [
      "play",
      "pause",
      "timeupdate",
      "loadedmetadata",
      "volumechange",
    ];
    events.forEach((e) => v.addEventListener(e, sync));
    sync();
    const keys = (e: KeyboardEvent) => {
      if (readOnly) return;
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        document.querySelector("dialog[open]")
      )
        return;
      const match = tools.find(([name]) => name[0] === e.key.toUpperCase());
      if (match) setTool(match[0]);
    };
    window.addEventListener("keydown", keys);
    return () => {
      events.forEach((e) => v.removeEventListener(e, sync));
      window.removeEventListener("keydown", keys);
    };
  }, [player, readOnly]);
  function toggle() {
    const v = player.current!;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  }
  function seek(x: number) {
    const v = player.current!;
    if (duration) {
      v.pause();
      v.currentTime = x * duration;
      setTime(v.currentTime);
    }
  }
  function add(m: Mark) {
    if (readOnly) return;
    player.current?.pause();
    mark(m);
    setTool("Auto");
  }
  function rect(e: PointerEvent) {
    const from = start.current!,
      to = position(e);
    return {
      x: Math.min(from.x, to.x),
      y: Math.min(from.y, to.y),
      width: Math.abs(from.x - to.x),
      height: Math.abs(from.y - to.y),
    };
  }
  return (
    <div className="review">
      {!readOnly && (
        <small>
          {tool === "Time"
            ? "Drag across the strip to mark a range"
            : tool === "Auto"
              ? "Click to play · Drag a box · Ctrl-drag the strip"
              : tool === "Point"
                ? "Click a point in the frame"
                : "Draw a box around the area to change"}
        </small>
      )}
      <div className="monitor">
        {!readOnly && (
          <div className="review-tools">
            {tools.map(([name, Icon]) => (
              <button
                key={name}
                aria-pressed={name === tool}
                title={name + " (" + name[0] + ")"}
                onClick={() => setTool(name)}
              >
                <Icon />
                {name[0]}
              </button>
            ))}
          </div>
        )}
        <div className="frame-size">
          <div
            className="frame"
            style={{
              width: "min(100%, " + ratio * 100 + "cqh)",
              aspectRatio: ratio,
            }}
          >
            {children}
            {!readOnly && (
              <div
                className="mark-layer"
                style={{ cursor: tool === "Auto" ? "pointer" : "crosshair" }}
                onPointerDown={(e) => {
                  if (!e.isPrimary || e.button !== 0) return;
                  start.current = position(e);
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (!start.current || tool === "Point" || tool === "Time")
                    return;
                  const r = rect(e);
                  Object.assign(box.current!.style, {
                    display: "block",
                    left: r.x * 100 + "%",
                    top: r.y * 100 + "%",
                    width: r.width * 100 + "%",
                    height: r.height * 100 + "%",
                  });
                }}
                onPointerUp={(e) => {
                  if (!start.current) return;
                  const r = rect(e);
                  const t = player.current!.currentTime;
                  if (tool === "Time") add({ time: t });
                  else if (
                    tool !== "Point" &&
                    r.width > 0.01 &&
                    r.height > 0.01
                  )
                    add({ time: t, ...r });
                  else if (tool === "Auto") toggle();
                  else add({ time: t, ...position(e) });
                }}
                onLostPointerCapture={() => {
                  start.current = null;
                  box.current!.style.display = "none";
                }}
              >
                <div className="mark-rect" ref={box} hidden />
                {marks.map(
                  (m, i) =>
                    m.x !== undefined &&
                    Math.abs(m.time - time) < 0.6 && (
                      <div
                        key={i}
                        className={"mark-rect" + (m.width ? "" : " pinpoint")}
                        style={{
                          left: m.x * 100 + "%",
                          top: m.y! * 100 + "%",
                          width: m.width ? m.width * 100 + "%" : 18,
                          height: m.height ? m.height * 100 + "%" : 18,
                        }}
                      >
                        {i + 1}
                      </div>
                    ),
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="transport">
        <button title={playing ? "Pause" : "Play"} onClick={toggle}>
          {playing ? <Pause /> : <Play />}
        </button>
        <div
          className="filmstrip"
          role="slider"
          tabIndex={0}
          aria-label="Video playhead"
          aria-valuemin={0}
          aria-valuenow={time}
          aria-valuemax={duration}
          onKeyDown={(e) => {
            if (duration && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
              e.preventDefault();
              seek(
                fraction(
                  (time + (e.key === "ArrowLeft" ? -1 : 1) / 24) / duration,
                ),
              );
            }
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 || !e.isPrimary) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            const x = position(e).x;
            range.current =
              tool === "Time" || e.ctrlKey || e.metaKey ? x : null;
            seek(x);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              seek(position(e).x);
          }}
          onPointerUp={(e) => {
            if (range.current !== null) {
              const a = range.current * duration,
                b = position(e).x * duration;
              if (Math.abs(b - a) > 0.04)
                add({ time: Math.min(a, b), end: Math.max(a, b) });
            }
          }}
          onLostPointerCapture={() => {
            range.current = null;
          }}
        >
          <Frames player={player} />
          <i style={{ left: (duration ? (time / duration) * 100 : 0) + "%" }} />
          {marks.map((m, i) => (
            <b
              key={i}
              style={{
                left: (m.time / (duration || 1)) * 100 + "%",
                width: m.end
                  ? ((m.end - m.time) / (duration || 1)) * 100 + "%"
                  : 3,
              }}
            />
          ))}
        </div>
        <div>
          <time>{clock(time)}</time>
          <button
            title="Playback speed"
            onClick={() => {
              const next = rate === 2 ? 0.5 : rate + 0.5;
              player.current!.playbackRate = next;
              setRate(next);
            }}
          >
            {rate}×
          </button>
        </div>
        {!readOnly && <button onClick={() => add({ time })}>Note</button>}
        <button
          title={muted ? "Unmute" : "Mute"}
          onClick={() => (player.current!.muted = !muted)}
        >
          {muted ? <VolumeX /> : <Volume2 />}
        </button>
        <button
          title="Fullscreen"
          onClick={() =>
            player.current?.closest(".review")?.requestFullscreen()
          }
        >
          <Maximize />
        </button>
      </div>
    </div>
  );
}
