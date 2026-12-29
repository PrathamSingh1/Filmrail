import { useEffect, useRef, type PointerEvent } from "react";
import { RotateCcw } from "lucide-react";
import type { StylePoint } from "../lib/studio";

const clamp = (n: number) =>
  Math.max(0, Math.min(1, Math.round(n * 100) / 100));
const center = { pace: 0.5, effects: 0.5 };
function draw(canvas: HTMLCanvasElement, point: StylePoint, base: StylePoint) {
  const width = canvas.clientWidth,
    height = canvas.clientHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx || !width || !height) return;
  const scale = window.devicePixelRatio || 1;
  if (
    canvas.width !== Math.round(width * scale) ||
    canvas.height !== Math.round(height * scale)
  ) {
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const pos = (p: StylePoint) =>
    [15 + p.pace * (width - 30), 32 + (1 - p.effects) * (height - 64)] as const;
  const [x, y] = pos(point),
    [a, b] = pos(base);
  const dot = (cx: number, cy: number, r: number) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
  };
  const cols = Math.max(1, Math.round((width - 30) / 15));
  for (let i = 0; i <= cols; i++)
    for (let j = 0; j <= 8; j++) {
      const cx = 15 + (i * (width - 30)) / cols,
        cy = 32 + (j * (height - 64)) / 8;
      const power = Math.exp(-((cx - x) ** 2 + (cy - y) ** 2) / 2300);
      dot(cx, cy, 1.25 + power * 3);
      ctx.fillStyle = "rgba(240,241,244," + (0.105 + power * 0.8) + ")";
      ctx.fill();
    }
  if (x !== a || y !== b) {
    ctx.strokeStyle = "#ffffff50";
    ctx.setLineDash([2, 3]);
    dot(a, b, 10);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(a, b);
    ctx.lineTo(x, y);
    ctx.stroke();
  }
  ctx.save();
  ctx.shadowColor = "#2bffbd";
  ctx.shadowBlur = 16;
  dot(x, y, 11);
  ctx.fillStyle = "#37d6a5";
  ctx.fill();
  ctx.restore();
  dot(x, y, 8);
  ctx.fillStyle = "#defff4";
  ctx.fill();
}
export function StylePad({
  base = center,
  point = base,
  change,
  make,
  version,
  busy,
}: {
  base?: StylePoint;
  point?: StylePoint;
  change: (p?: StylePoint) => void;
  make: () => void;
  version: number;
  busy: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const dragging = useRef<number | null>(null);

  useEffect(() => {
    const el = canvas.current!;
    const paint = () => draw(el, point, base);
    const observer = new ResizeObserver(paint);
    observer.observe(el);
    paint();
    return () => observer.disconnect();
  }, [point, base]);
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const bounds = e.currentTarget.getBoundingClientRect();
    const p = {
      pace: clamp((e.clientX - bounds.left - 15) / (bounds.width - 30)),
      effects: clamp(1 - (e.clientY - bounds.top - 32) / (bounds.height - 64)),
    };
    draw(e.currentTarget, p, base);
    return p;
  }
  const { pace, effects } = point;
  const changes = [
    pace !== base.pace ? (pace > base.pace ? "Faster" : "Calmer") : "",
    effects !== base.effects
      ? effects > base.effects
        ? "More effects"
        : "Fewer effects"
      : "",
  ].filter(Boolean);
  const name =
    Math.abs(pace - 0.5) < 0.12 && Math.abs(effects - 0.5) < 0.12
      ? "Balanced"
      : effects > 0.5
        ? pace > 0.5
          ? "Hype"
          : "Cinematic"
        : pace > 0.5
          ? "Jump-cut vlog"
          : "Podcast";
  function commit(p: StylePoint) {
    change(p.pace === base.pace && p.effects === base.effects ? undefined : p);
  }
  return (
    <section className="style-pad">
      <header>
        <strong>Edit style</strong>
        <span>{name}</span>
        <small>Drag the dot</small>
      </header>
      <div className="dot-field">
        <canvas
          ref={canvas}
          aria-label="Edit style. Use arrow keys for pace and effects."
          tabIndex={0}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            dragging.current = e.pointerId;
            move(e);
          }}
          onPointerMove={(e) => {
            if (dragging.current === e.pointerId) move(e);
          }}
          onPointerUp={(e) => {
            if (dragging.current !== e.pointerId) return;
            dragging.current = null;
            commit(move(e));
          }}
          onLostPointerCapture={(e) => {
            if (dragging.current === e.pointerId) {
              dragging.current = null;
              draw(e.currentTarget, point, base);
            }
          }}
          onKeyDown={(e) => {
            if (!e.key.startsWith("Arrow")) return;
            e.preventDefault();
            commit({
              pace: clamp(
                pace +
                  (e.key === "ArrowLeft"
                    ? -0.05
                    : e.key === "ArrowRight"
                      ? 0.05
                      : 0),
              ),
              effects: clamp(
                effects +
                  (e.key === "ArrowDown"
                    ? -0.05
                    : e.key === "ArrowUp"
                      ? 0.05
                      : 0),
              ),
            });
          }}
        />
        <div>
          <span>Cinematic</span>
          <span>more effects ↑</span>
          <span>Hype</span>
        </div>
        <div>
          <span>Podcast</span>
          <span>← calmer · faster →</span>
          <span>Jump-cut vlog</span>
        </div>
      </div>
      <footer aria-live="polite">
        {changes.length ? (
          <>
            <button
              className="icon"
              title="Reset style"
              onClick={() => change()}
            >
              <RotateCcw />
            </button>
            <span>Changed · {changes.join(" · ")}</span>
            <button className="paper" disabled={busy} onClick={make}>
              Make v{version}
            </button>
          </>
        ) : (
          <button
            onClick={() => {
              document
                .querySelector<HTMLTextAreaElement>(".composer textarea")
                ?.focus();
            }}
          >
            {version === 1
              ? "Describe your edit"
              : "A wish for the next version"}
          </button>
        )}
      </footer>
    </section>
  );
}
