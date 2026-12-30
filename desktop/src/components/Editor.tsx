import { Review } from "./Review";
import type { Mark } from "../lib/studio";
import { toast } from "sonner";
import { StylePad } from "./StylePad";
import {
  reasoningLabels,
  startedActions,
  durationOf,
  request,
  type StylePoint,
} from "../lib/studio";
import { useState, useRef, useEffect } from "react";
import { gsap } from "gsap";
import { Scrubber } from "./Scrubber";
import { locateEdit, locateSource } from "../lib/playback";
import { Timeline } from "./Timeline";
import {
  Check,
  ChevronDown,
  Circle,
  CircleAlert,
  Clock3,
  Download,
  Film,
  LoaderCircle,
  Minus,
  PanelBottom,
  ScanLine,
  History,
  CircleCheck,
  ArrowUpRight,
} from "lucide-react";
import {
  clock,
  media,
  poster,
  type Run,
  type Asset,
  type EditingEvent,
  type SourceRange,
} from "../lib/studio";

function Matrix({ progress, reveal }: { progress: number; reveal: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext("2d")!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const draw = (t: number) => {
      const rows = 53,
        cols = reveal
          ? Math.max(
              1,
              Math.min(
                200,
                Math.round(
                  (rows * canvas.clientWidth) / (canvas.clientHeight || 530),
                ),
              ),
            )
          : 30;
      if (canvas.width !== cols * 10) canvas.width = cols * 10;
      ctx.clearRect(0, 0, canvas.width, 530);
      for (let x = 0; x < cols; x++) {
        const wave =
          1.6 * Math.sin(x * 0.35 + t * 2) + 0.9 * Math.cos(x * 0.71 - t * 3);
        const level = Math.round(
          (reveal ? 1 - progress : progress) * rows + wave,
        );
        for (let y = 0; y < rows; y++) {
          const d = level - y;
          if (d <= 0 && reveal) continue;
          ctx.fillStyle =
            d <= 0
              ? "#242429"
              : d <= 2
                ? "hsl(" + ((323 + x * 2 + t * 15) % 360) + " 64% 68%)"
                : "hsl(240 4% " + (11 + (12 * y) / rows) + "%)";
          const size = d <= 0 ? 1.5 : 8;
          ctx.fillRect(
            x * 10 + 5 - size / 2,
            525 - y * 10 - size / 2,
            size,
            size,
          );
        }
      }
    };
    const sync = () => {
      gsap.ticker.remove(draw);
      draw(0);
      if (!motion.matches && !document.hidden) gsap.ticker.add(draw);
    };
    sync();
    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      gsap.ticker.remove(draw);
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [progress, reveal]);
  return (
    <canvas className="matrix" width={300} height={530} ref={ref} aria-hidden />
  );
}

const icons = {
  running: LoaderCircle,
  completed: Check,
  skipped: Minus,
  failed: CircleAlert,
  pending: Circle,
};
const titles = {
  running: "Working on your video",
  completed: "Video ready",
  failed: "Edit failed",
  superseded: "Edit redirected",
};

function Action({ event, run }: { event: EditingEvent; run: Run }) {
  const Icon = icons[event.status];
  const skippedAfterCheck =
    event.status === "skipped" &&
    event.startedAt &&
    run.status !== "superseded";
  return (
    <details
      className={"action " + event.status}
      open={event.status === "failed" || skippedAfterCheck ? true : undefined}
    >
      <summary>
        <time>
          {event.startedAt
            ? clock(
                Math.max(
                  0,
                  (Date.parse(event.startedAt) - Date.parse(run.startedAt)) /
                    1000,
                ),
              )
            : "—"}
        </time>
        <b data-kind={event.category}>{event.category}</b>
        <span>
          {event.title}
          {event.status === "running" && event.progress
            ? " · " + event.progress + "%"
            : ""}
        </span>
        <Icon
          aria-label={event.status}
          className={event.status === "running" ? "spin" : ""}
        />
      </summary>
      <p>
        {event.description ||
          (event.status === "running"
            ? "In progress…"
            : "Waiting for earlier actions.")}
      </p>
    </details>
  );
}

function Turn({
  run,
  latest,
  version,
  assets,
  select,
}: {
  run: Run;
  version: number;
  latest: boolean;
  assets: Asset[];
  select: (id: string) => void;
}) {
  const [open, setOpen] = useState(
    run.status === "running" || run.status === "failed",
  );
  const visible = startedActions(run);
  const skipped = run.events.filter(
    (e) => !e.startedAt && e.status === "skipped",
  );
  const seconds = run.completedAt
    ? (Date.parse(run.completedAt) - Date.parse(run.startedAt)) / 1000
    : 0;
  const done = run.status === "completed";
  const decision = run.options?.decision;
  useEffect(() => {
    setOpen(run.status === "running" || run.status === "failed");
  }, [run.status]);
  return (
    <article className="turn">
      <header className="turn-meta">
        <span>Version {version}</span>
        <span>
          {run.model === "Codex"
            ? (run.options?.gptModel ?? "Codex Auto")
            : run.model}
        </span>
        <time dateTime={run.startedAt}>
          {new Date(run.startedAt).toLocaleTimeString(undefined, {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </time>
      </header>
      <div className="message">
        <div className="sources">
          {[...run.sourceIds, run.referenceId].map((id, i) => {
            const a = assets.find((a) => a.id === id);
            return (
              a && (
                <div key={i} title={a.name}>
                  <img alt={a.name} src={poster(a)} />
                  {id === run.referenceId && <Film />}
                </div>
              )
            );
          })}
        </div>
        <p>{run.prompt}</p>
        {run.options?.marks?.map((m, i) => (
          <small key={i}>
            Mark {i + 1} · {clock(m.time)} {m.end && "– " + clock(m.end)}{" "}
          </small>
        ))}
      </div>
      <div className="effort-label">
        {run.model === "Codex" &&
          "Reasoning " +
            reasoningLabels[run.options?.reasoningEffort ?? "auto"] +
            " · "}
        Render {run.effort}
      </div>
      <div className="feed-box">
        <button
          className="feed-title"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {run.status === "running" ? (
            <LoaderCircle className="spin" />
          ) : run.status === "completed" ? (
            <CircleCheck className="complete-icon" />
          ) : run.status === "failed" ? (
            <CircleAlert className="failure-icon" />
          ) : (
            <Minus />
          )}
          <strong>
            {done ? "Worked for " + clock(seconds) : titles[run.status]}
          </strong>
          <span>
            {visible.length === 1 ? "1 action" : visible.length + " actions"}
          </span>
          <ChevronDown />
        </button>
        <span className="sr-only" role="status">
          {visible.at(-1)?.title}
        </span>
        <div className="steps" aria-hidden>
          {visible.map((e) => (
            <i
              key={e.id}
              data-kind={e.category}
              className={e.status}
              title={e.title}
            />
          ))}
        </div>
        {open && (
          <>
            <div className="activity">
              {visible.map((e) => (
                <Action key={e.id} event={e} run={run} />
              ))}
            </div>
            {done && !!skipped.length && (
              <details className="skipped-list">
                <summary>{skipped.length} skipped</summary>
                {skipped.map((e) => (
                  <Action key={e.id} event={e} run={run} />
                ))}
              </details>
            )}
          </>
        )}
      </div>
      {done && (
        <div className="answer">
          <button onClick={() => select(run.id)}>
            v{version} · {clock(durationOf(run))} · {run.timeline?.length} clips{" "}
            <ArrowUpRight />
          </button>
          {decision && (
            <p>
              {decision.style.charAt(0).toUpperCase() + decision.style.slice(1)}{" "}
              grade
              {decision.zoom !== "off"
                ? " · " + decision.zoomPercent + "% " + decision.zoom + " zoom"
                : ""}
              {run.hasSubtitles ? " · timed captions" : ""}
              {decision.mute
                ? " · muted"
                : decision.clean
                  ? " · dialogue cleanup"
                  : ""}
            </p>
          )}
          <p>
            {run.events.findLast((e) => e.category === "EXPORT")?.description}
          </p>
          <div className="result-card">
            <video
              onClick={() => select(run.id)}
              playsInline
              src={media(run.id, "final") + "#t=0.05"}
              preload="metadata"
              aria-label={"Version " + version + " result"}
            />
            <div>
              <strong>Filmrail-v{version}.mp4</strong>
              <small>Video · {clock(durationOf(run))}</small>
            </div>
            <footer>
              <a href={media(run.id, "download")}>Save…</a>
              <button
                onClick={() =>
                  request("/media/" + run.id + "/reveal", {}).catch(() =>
                    toast.error("Could not open the media folder."),
                  )
                }
              >
                Show in folder
              </button>
              <button onClick={() => select(run.id)}>View v{version}</button>
            </footer>
          </div>
        </div>
      )}
    </article>
  );
}

export function Conversation({
  runs,
  assets,
  select,
  selected,
  style,
  change,
  make,
  save,
  busy,
}: {
  runs: Run[];
  assets: Asset[];
  select: (id: string) => void;
  selected: Run;
  style?: StylePoint;
  change: (point?: StylePoint) => void;
  make: () => void;
  save: () => void;
  busy: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const last = runs.at(-1)!;
  const count = startedActions(last).length;
  useEffect(() => {
    follow.current = true;
  }, [last.id, selected.id]);
  useEffect(() => {
    const node = ref.current!;
    function scroll() {
      if (follow.current) node.scrollTop = node.scrollHeight;
    }
    scroll();
    const observer = new ResizeObserver(scroll);
    observer.observe(node);
    return () => observer.disconnect();
  }, [last.id, last.status, count, selected.id]);
  return (
    <div
      className="conversation"
      ref={ref}
      onScroll={(e) => {
        const n = e.currentTarget;
        follow.current = n.scrollHeight - n.scrollTop - n.clientHeight < 60;
      }}
    >
      {runs.map((run, i) => (
        <Turn
          key={run.id}
          run={run}
          latest={last === run}
          version={i + 1}
          assets={assets}
          select={select}
        />
      ))}
      {selected.status === "completed" && (
        <>
          <div className="next-edit">
            <p>Tell me what to change, or point at the video.</p>
            <button className="soft" onClick={save}>
              Save v{runs.indexOf(selected) + 1} as a template
            </button>
          </div>
          <StylePad
            key={selected.id}
            base={selected.options?.appliedStyle ?? selected.options?.stylePad}
            point={style}
            change={change}
            make={make}
            version={runs.length + 1}
            busy={busy}
          />
        </>
      )}
    </div>
  );
}

export function Preview({
  marks,
  mark,
  post,
  applyCuts,
  busy,
  run,
  assets,
  versions,
  select,
}: {
  run: Run;
  assets: Asset[];
  versions: Run[];
  marks: Mark[];
  mark: (m: Mark) => void;
  post: () => void;
  select: (id: string) => void;
  applyCuts: (ranges: SourceRange[] | null) => void;
  busy: boolean;
}) {
  const player = useRef<HTMLVideoElement>(null);
  const pendingSeek = useRef<{ time: number; play: boolean } | null>(null);
  const segment = useRef(-1);
  const [before, setBefore] = useState(false);
  const [source, setSource] = useState(0);
  const [timeline, setTimeline] = useState(false);
  const [now, setNow] = useState(Date.now);
  const done = run.status === "completed",
    working = run.status === "running";
  const active = run.events.find((e) => e.status === "running");
  const elapsed = Math.max(
    0,
    ((run.completedAt ? Date.parse(run.completedAt) : now) -
      Date.parse(run.startedAt)) /
      1000,
  );
  const hasEdit = run.preview || done;
  const original = before || !hasEdit;
  const src = original
    ? media(run.sourceIds[source], "original")
    : media(run.id, done ? "final" : "draft");
  useEffect(() => {
    if (!working) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [working]);
  function switchView(showSource: boolean) {
    if (original === showSource) return;
    const video = player.current;
    const time = video?.currentTime ?? 0;
    const clips = run.timeline ?? [];
    let target = time;
    if (showSource) {
      const match = locateSource(clips, time);
      if (match) {
        segment.current = match.index;
        setSource(Math.max(0, run.sourceIds.indexOf(match.assetId)));
        target = match.time;
      }
    } else if (clips.length) {
      target = locateEdit(clips, run.sourceIds[source], time, segment.current);
    }
    pendingSeek.current = { time: target, play: video?.paused === false };
    setBefore(showSource);
  }
  function jumpToCut(time: number) {
    if (!hasEdit) return;
    if (original) {
      pendingSeek.current = { time, play: false };
      setBefore(false);
    } else if (player.current) {
      player.current.pause();
      player.current.currentTime = time;
    }
  }
  const finished = run.events.filter(
    (e) => e.status === "completed" || e.status === "skipped",
  ).length;
  const [aspect, setAspect] = useState("");
  const [showMedia, setShowMedia] = useState(false);
  const video = (
    <video
      key={src}
      poster={original ? media(run.sourceIds[source], "poster") : undefined}
      src={src}

      playsInline
      preload="auto"
      ref={player}
      onLoadedMetadata={(event) => {
        const ratio =
          event.currentTarget.videoWidth / event.currentTarget.videoHeight;
        setAspect(
          Math.abs(ratio - 9 / 16) < 0.01
            ? "9:16"
            : Math.abs(ratio - 16 / 9) < 0.01
              ? "16:9"
              : ratio.toFixed(2) + "∶1",
        );
        const pending = pendingSeek.current;
        if (!pending) return;
        pendingSeek.current = null;
        const video = event.currentTarget;
        video.currentTime = Math.min(pending.time, video.duration);
        if (pending.play) void video.play().catch(() => {});
      }}
      aria-label="Video preview"
    />
  );
  return (
    <section className="preview">
      <div className="preview-tools">
        <label className="version-picker">
          <History />
          <select
            aria-label="Preview version"
            value={run.id}
            onChange={(e) =>
              select(
                e.target.value === versions.at(-1)?.id ? "" : e.target.value,
              )
            }
          >
            {versions.map((item, index) => (
              <option key={item.id} value={item.id}>
                v{index + 1} · {item.prompt.slice(0, 32)}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <small className="spec">
          {aspect} · {clock(durationOf(run))}
        </small>
        <div className="spacer" />
        <div className="toggle">
          <button aria-pressed={!showMedia} onClick={() => setShowMedia(false)}>
            Video
          </button>
          <button aria-pressed={showMedia} onClick={() => setShowMedia(true)}>
            Media
          </button>
        </div>
        {done && run.hasSubtitles && (
          <a
            className="subtitle-download"
            href={media(run.id, "subtitles")}
            aria-label="Download edited subtitles as SRT"
            title="Download edited subtitles"
          >
            <Download />
            SRT
          </a>
        )}
        {done && (
          <a
            className="export"
            title="Export MP4"
            aria-label="Export MP4"
            href={media(run.id, "download")}
          >
            <Download />
            <span>Export</span>
          </a>
        )}
        {done && (
          <button className="paper" onClick={post}>
            Post
          </button>
        )}
      </div>
      <div className="screen">
        {showMedia ? (
          <div className="source-browser">
            {run.sourceIds.map((id, i) => (
              <button
                key={id}
                onClick={() => {
                  setSource(i);
                  setBefore(true);
                  setShowMedia(false);
                }}
              >
                <img alt="" src={media(id, "poster")} />
                <span>{assets.find((a) => a.id === id)?.name}</span>
              </button>
            ))}
          </div>
        ) : working && !before && !run.preview ? null : (
          <Review
            key={src}
            readOnly={original || !done}
            player={player}
            marks={original ? [] : marks}
            mark={mark}
          >
            {video}
            {working && !before && run.preview && (
              <div className="generation reveal">
                <Matrix progress={(active?.progress ?? 0) / 100} reveal />
              </div>
            )}
          </Review>
        )}
        {working && !before && !showMedia && !run.preview && (
          <div className={"generation" + (run.preview ? " reveal" : "")}>
            <Matrix
              progress={
                run.preview
                  ? (active?.progress ?? 0) / 100
                  : (finished + (active?.progress ?? 0) / 100) /
                    (run.events.length || 1)
              }
              reveal={run.preview}
            />
            <strong>Working for {clock(elapsed)}</strong>
            <small>{active?.title ?? "Preparing your edit…"}</small>
          </div>
        )}
      </div>
      {original && run.sourceIds.length > 1 && (
        <div className="source-switch">
          {run.sourceIds.map((id, i) => (
            <button
              key={id}
              aria-pressed={i === source}
              onClick={() => {
                pendingSeek.current = null;
                segment.current = -1;
                setSource(i);
              }}
            >
              <img alt={"Source " + (i + 1)} src={media(id, "poster")} />
            </button>
          ))}
        </div>
      )}
      <div className="stage">
        <div className="toggle">
          <button
            aria-pressed={original && (!working || before)}
            onClick={() => {
              setShowMedia(false);
              working ? setBefore(true) : switchView(true);
            }}
          >
            Before
          </button>
          <button
            disabled={!hasEdit && !working}
            aria-pressed={working ? !before : !original}
            onClick={() => {
              setShowMedia(false);
              working ? setBefore(false) : switchView(false);
            }}
          >
            {done ? "After" : "Preview"}
          </button>
        </div>
        {working ? (
          <ScanLine />
        ) : done ? (
          <CircleCheck className="complete-icon" />
        ) : run.status === "failed" ? (
          <CircleAlert className="failure-icon" />
        ) : (
          <Film />
        )}
        <span
          role="status"
          title={working ? active?.title : titles[run.status]}
        >
          {working ? active?.title || "Preparing edit…" : titles[run.status]}
        </span>
        <div className="spacer" />
        {working && run.events.length > 0 && (
          <small className="action-counter" title="Actions processed">
            {finished} / {run.events.length}
          </small>
        )}
        <Clock3 />
        <time>{clock(elapsed)}</time>
      </div>
      {working && (
        <progress
          value={finished + (active?.progress ?? 0) / 100}
          max={run.events.length || 1}
          aria-label="Actions processed"
        />
      )}
      {!!run.timeline?.length && (
        <div className="timeline">
          <button
            onClick={() => setTimeline(!timeline)}
            aria-expanded={timeline}
          >
            <PanelBottom />
            Timeline <ChevronDown />
            <small>
              {run.timeline.length}{" "}
              {run.timeline.length === 1 ? "clip" : "clips"} ·{" "}
              {clock(
                run.timeline.reduce((total, clip) => total + clip.duration, 0),
              )}
            </small>
          </button>
          <div hidden={!timeline}>
            {timeline && !original && done && !showMedia && (
              <Scrubber key={src} player={player} />
            )}
            <Timeline
              run={run}
              assets={assets}
              canEdit={done && !busy}
              apply={applyCuts}
              playhead={() =>
                original ? NaN : (player.current?.currentTime ?? 0)
              }
              jump={jumpToCut}
            />
          </div>
        </div>
      )}
    </section>
  );
}
