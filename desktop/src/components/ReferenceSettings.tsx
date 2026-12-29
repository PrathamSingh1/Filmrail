import { useRef, useState, type PointerEvent } from "react";
import { ChevronDown, Film, Replace, X } from "lucide-react";
import {
  original,
  poster,
  clock,
  type Asset,
  type ReferenceStyle,
  type Run,
} from "../lib/studio";

type Props = {
  asset: Asset;
  value?: ReferenceStyle;
  scenes?: NonNullable<Run["options"]>["referenceScenes"];
  disabled: boolean;
  save: (value: ReferenceStyle) => void;
  remove: () => void;
  replace: () => void;
};
const modes = {
  auto: [
    "Automatic",
    "Match scene timing, camera movement and text. Use cutouts for graphic layouts.",
  ],
  graphic: [
    "Graphic",
    "Use presenter cutouts, bold type and backgrounds drawn from the reference palette.",
  ],
  footage: [
    "Keep background",
    "Keep your footage and match movement, caption placement and color.",
  ],
  grade: [
    "Color only",
    "Match the overall grade and keep your original framing.",
  ],
} as const;
const initial = { count: 7, time: 0, x: 0, y: 0, width: 1, height: 1 };
function point(e: PointerEvent<HTMLDivElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  return {
    x: clamp((e.clientX - r.left) / r.width),
    y: clamp((e.clientY - r.top) / r.height),
  };
}

export function ReferenceSettings({
  asset,
  value,
  save,
  remove,
  disabled,
  replace,
  scenes,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const anchor = useRef<{ x: number; y: number } | null>(null);
  const [mode, setMode] = useState(value?.mode ?? "auto");
  const [selecting, setSelecting] = useState(!!value?.board);
  const [row, setRow] = useState(value?.board ?? initial);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState({
    width: asset.width || 1920,
    height: asset.height || 1080,
  });
  const end = Math.max(0, asset.duration - 0.04);
  const width = (size.width * row.width) / row.count,
    height = size.height * row.height;
  const invalid =
    selecting &&
    (error ||
      Math.min(width, height) < 24 ||
      row.width < 0.05 ||
      row.height < 0.05);
  function seek(time: number) {
    const position = Math.min(end, Math.max(0, time));
    if (video.current) video.current.currentTime = position;
    setRow({ ...row, time: position });
  }
  function draw(e: PointerEvent<HTMLDivElement>) {
    if (!anchor.current) return;
    const a = anchor.current,
      b = point(e);
    setRow({
      ...row,
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      width: Math.abs(a.x - b.x),
      height: Math.abs(a.y - b.y),
    });
  }
  return (
    <>
      <div className="ref-chip">
        <button
          disabled={disabled}
          title={asset.name}
          onClick={() => {
            setMode(value?.mode ?? "auto");
            setSelecting(!!value?.board);
            setRow(value?.board ?? initial);
            setError(false);
            setOpen(true);
            dialog.current?.showModal();
          }}
        >
          <img src={poster(asset)} alt="" />
          <strong>Reference style</strong>
          {scenes?.length ? (
            <span className="ref-colors">
              {scenes.slice(0, 7).map((s, i) => (
                <i
                  key={i}
                  title={s.layout}
                  style={{ background: "rgb(" + s.accent.join(",") + ")" }}
                />
              ))}
            </span>
          ) : null}
          <span>
            {value?.board
              ? value.board.count + " panels"
              : modes[value?.mode ?? "auto"][0]}
          </span>
          <ChevronDown />
        </button>
        <button title="Remove reference" disabled={disabled} onClick={remove}>
          <X />
        </button>
      </div>
      <dialog
        ref={dialog}
        className="reference-dialog"
        aria-label="Reference style"
        onClose={() => setOpen(false)}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="dialog-content">
          <header>
            <h2>Reference style</h2>
            <button
              className="icon"
              title="Close"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </header>
          <div className="reference-source">
            <Film />
            <span title={asset.name}>{asset.name}</span>
            <small>{clock(asset.duration)}</small>
            <button
              title="Replace reference"
              onClick={() => {
                dialog.current?.close();
                replace();
              }}
            >
              <Replace /> Replace
            </button>
          </div>
          <div className="reference-modes">
            {(Object.keys(modes) as ReferenceStyle["mode"][]).map((key) => (
              <button
                key={key}
                aria-pressed={mode === key}
                onClick={() => {
                  setMode(key);
                  if (key === "grade") setSelecting(false);
                }}
              >
                {modes[key][0]}
              </button>
            ))}
          </div>
          <p>{modes[mode][1]}</p>
          {mode !== "grade" && (
            <label className="reference-toggle">
              <input
                type="checkbox"
                checked={selecting}
                onChange={(e) => {
                  setSelecting(e.target.checked);
                  setError(false);
                }}
              />
              Use a storyboard row from a recording
            </label>
          )}
          {open && selecting && (
            <>
              <div className="row-picker">
                <div
                  className="row-frame"
                  style={{
                    width:
                      "min(100%, calc(clamp(155px, 94dvh - 462px, 48dvh) * " +
                      size.width / size.height +
                      "))",
                    aspectRatio: size.width / size.height,
                  }}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    anchor.current = point(e);
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={draw}
                  onPointerUp={(e) => {
                    draw(e);
                    anchor.current = null;
                  }}
                  onLostPointerCapture={() => {
                    anchor.current = null;
                  }}
                >
                  <video
                    muted
                    ref={video}
                    src={original(asset)}
                    preload="auto"
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      setSize({ width: v.videoWidth, height: v.videoHeight });
                      v.currentTime = row.time;
                    }}
                    onError={() => setError(true)}
                  />
                  <div
                    className="row-box"
                    style={{
                      left: row.x * 100 + "%",
                      top: row.y * 100 + "%",
                      width: row.width * 100 + "%",
                      height: row.height * 100 + "%",
                    }}
                  >
                    {Array.from({ length: row.count }, (_, i) => (
                      <span key={i} />
                    ))}
                  </div>
                </div>
              </div>
              <div className="reference-time">
                <span>{clock(row.time)}</span>
                <input
                  aria-label="Scrub reference"
                  type="range"
                  min="0"
                  max={end}
                  step=".01"
                  value={row.time}
                  onChange={(e) => seek(+e.target.value)}
                />
              </div>
              <div className="row-values">
                <label>
                  Seconds
                  <input
                    type="number"
                    min="0"
                    max={end}
                    step=".01"
                    value={row.time}
                    onChange={(e) => seek(+e.target.value)}
                  />
                </label>
                <label>
                  Panels
                  <select
                    value={row.count}
                    onChange={(e) => setRow({ ...row, count: +e.target.value })}
                  >
                    {Array.from({ length: 12 }, (_, i) => (
                      <option key={i}>{i + 1}</option>
                    ))}
                  </select>
                </label>
                {(["x", "y", "width", "height"] as const).map((key, i) => (
                  <label key={key}>
                    {["Left", "Top", "Width", "Height"][i]} %
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step=".1"
                      value={+(row[key] * 100).toFixed(1)}
                      onChange={(e) => {
                        const next = {
                          ...row,
                          [key]: Math.max(
                            0,
                            Math.min(1, +e.target.value / 100),
                          ),
                        };
                        next.width = Math.min(next.width, 1 - next.x);
                        next.height = Math.min(next.height, 1 - next.y);
                        setRow(next);
                      }}
                    />
                  </label>
                ))}
              </div>
              {invalid ? (
                <p role="alert">
                  {error
                    ? "Can't display this recording. Try an H.264 MP4."
                    : "Draw a larger row or choose fewer panels."}
                </p>
              ) : (
                <p>
                  Drag around one row of equal panels, left to right. Each panel
                  is {Math.round(width)} × {Math.round(height)} px.
                </p>
              )}
            </>
          )}
          <footer>
            <small>Uses your footage and audio. Keeps the cut length.</small>
            <button
              className="primary"
              disabled={invalid}
              onClick={() => {
                save({ mode, board: selecting ? row : undefined });
                dialog.current?.close();
              }}
            >
              Apply style
            </button>
          </footer>
        </div>
      </dialog>
    </>
  );
}
