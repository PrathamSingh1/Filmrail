import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Scissors,
  Trash2,
} from "lucide-react";
import { media, type Asset, type Run, type SourceRange } from "../lib/studio";

type Segment = SourceRange & { seek: number; speed: number };
type Props = {
  run: Run;
  assets: Asset[];
  canEdit: boolean;
  jump: (offset: number) => void;
  playhead: () => number;
  apply: (ranges: SourceRange[] | null) => void;
};
export function Timeline({
  run,
  assets,
  canEdit,
  jump,
  playhead,
  apply,
}: Props) {
  const original = () =>
    run.timeline!.map((c) => ({
      assetId: c.assetId,
      start: c.start,
      end: c.end ?? c.start + c.duration,
      seek: c.offset,
      speed: c.end ? (c.end - c.start) / c.duration : 1,
    }));
  const [items, setItems] = useState<Segment[]>(original);
  const [selected, select] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState("");
  const current = items[selected];
  const source = assets.find((a) => a.id === current.assetId);
  const update = (next: Segment[], index = selected) => {
    setItems(next);
    select(index);
    setDirty(true);
    setNotice("");
  };
  function move(delta: number) {
    const copy = [...items];
    copy.splice(selected, 1);
    copy.splice(selected + delta, 0, current);
    update(copy, selected + delta);
  }
  function split() {
    const time = playhead();
    const at = current.start + (time - current.seek) * current.speed;
    if (
      !Number.isFinite(at) ||
      at - current.start < 0.08 ||
      current.end - at < 0.08
    )
      return setNotice(
        "Position the playhead inside this segment in After view.",
      );
    const copy = [...items];
    copy.splice(
      selected,
      1,
      { ...current, end: at },
      { ...current, start: at, seek: time },
    );
    update(copy, selected + 1);
  }
  function trim(key: "start" | "end", value: number) {
    if (!Number.isFinite(value)) return;
    const copy = [...items];
    copy[selected] = { ...current, [key]: value };
    if (key === "start")
      copy[selected].seek += (value - current.start) / current.speed;
    update(copy);
  }
  const invalid = items.some(
    (s) =>
      s.start < 0 ||
      s.end - s.start < 0.05 ||
      s.end >
        (assets.find((a) => a.id === s.assetId)?.duration ?? Infinity) + 0.001,
  );
  return (
    <div>
      <div className="segments">
        {items.map((clip, i) => (
          <button
            key={i}
            aria-pressed={i === selected}
            disabled={run.status !== "completed"}
            style={{
              flex: Math.max(0.05, clip.end - clip.start),
              backgroundImage: "url(" + media(clip.assetId, "poster") + ")",
            }}
            title={
              (assets.find((a) => a.id === clip.assetId)?.name ?? "Clip") +
              " · " +
              clip.start.toFixed(2) +
              "s"
            }
            onClick={() => {
              select(i);
              setNotice("");
              jump(clip.seek);
            }}
          >
            {((clip.end - clip.start) / clip.speed).toFixed(1)}s
          </button>
        ))}
      </div>
      {canEdit && (
        <>
          <div className="cut-controls">
            <button
              className="icon"
              title="Move left"
              disabled={!selected}
              onClick={() => move(-1)}
            >
              <ChevronLeft />
            </button>
            <button
              className="icon"
              title="Move right"
              disabled={selected === items.length - 1}
              onClick={() => move(1)}
            >
              <ChevronRight />
            </button>
            <button
              className="icon"
              title="Split at playhead"
              disabled={items.length >= 120}
              onClick={split}
            >
              <Scissors />
            </button>
            <button
              className="icon"
              title="Remove clip"
              disabled={items.length === 1}
              onClick={() =>
                update(
                  items.filter((_, i) => i !== selected),
                  Math.max(0, selected - 1),
                )
              }
            >
              <Trash2 />
            </button>
            {(["start", "end"] as const).map((key) => (
              <label key={key}>
                {key === "start" ? "In" : "Out"}
                <input
                  type="number"
                  aria-label={"Source " + key + " in seconds"}
                  step=".05"
                  min="0"
                  max={source?.duration}
                  value={Number(current[key].toFixed(3))}
                  onChange={(e) => trim(key, e.target.valueAsNumber)}
                />
              </label>
            ))}
            <div className="spacer" />
            <button
              title="Discard changes"
              className="icon"
              disabled={!dirty}
              onClick={() => {
                setItems(original());
                select(0);
                setDirty(false);
                setNotice("");
              }}
            >
              <RotateCcw />
            </button>
            <button
              className="primary"
              disabled={!dirty || invalid}
              onClick={() =>
                apply(
                  items.map(({ assetId, start, end }) => ({
                    assetId,
                    start,
                    end,
                  })),
                )
              }
            >
              Apply cuts
            </button>
          </div>
          <div className="cut-info">
            <small>
              {invalid
                ? "Check the in and out points. Minimum length is 0.05s."
                : notice ||
                  source?.name +
                    " · source seconds · " +
                    (dirty
                      ? "Apply to update preview"
                      : "Select a clip to edit")}
            </small>
            {run.options?.ranges && (
              <button onClick={() => apply(null)}>
                Reset to automatic cuts
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
