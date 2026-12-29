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

function Wave() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const draw = (time: number) => {
      ctx.clearRect(0, 0, 260, 60);
      for (let i = 0; i < 52; i++) {
        const amplitude = Math.sin((i * Math.PI) / 52);
        const h =
          3 +
          amplitude *
            (18 +
              10 * Math.cos(i * 0.63 + time * 6) +
              12 * Math.sin(i * 0.32 - time * 4));
        ctx.fillStyle = "rgba(242,244,255," + (0.35 + 0.65 * amplitude) + ")";
        ctx.fillRect(i * 5, 30 - h / 2, 2, h);
      }
    };
    draw(0);
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      gsap.ticker.remove(draw);
      if (!preference.matches && !document.hidden) gsap.ticker.add(draw);
      else draw(0);
    };
    sync();
    preference.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      gsap.ticker.remove(draw);
      preference.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return <canvas width="260" height="60" ref={ref} aria-hidden />;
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
  const skippedAfterCheck = event.status === "skipped" && event.startedAt && run.status !== "superseded";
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
  const [open, setOpen] = useState(latest);
  const [showSkipped, setShowSkipped] = useState(false);
  const skipped =
    run.status === "completed"
      ? run.events.filter((e) => e.status === "skipped" && !e.startedAt).length
      : 0;
  const visible =
    skipped && !showSkipped
      ? run.events.filter((e) => e.status !== "skipped" || e.startedAt)
      : run.events;
  useEffect(() => {
    setOpen(latest);
  }, [latest]);
  return (
    <article className="turn">
      <header className="turn-meta">
        <span>Version {version}</span>
        <span>{run.model}</span>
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
      </div>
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
        <strong>{titles[run.status]}</strong>
        <span>
          {run.events.length === 1
            ? "1 action"
            : run.events.length + " actions"}
        </span>
        <ChevronDown />
      </button>
      {open && (
        <>
          <div className="activity">
            {visible.map((e) => (
              <Action key={e.id} event={e} run={run} />
            ))}
          </div>
          {!!skipped && (
            <button
              className="skipped-switch"
              aria-expanded={showSkipped}
              onClick={() => setShowSkipped(!showSkipped)}
            >
              <ChevronDown />
              {showSkipped ? "Hide" : "Show"} {skipped} skipped{" "}
              {skipped === 1 ? "action" : "actions"}
            </button>
          )}
          {!latest && run.status === "completed" && (
            <button className="soft" onClick={() => select(run.id)}>
              View this version <ArrowUpRight />
            </button>
          )}
        </>
      )}
    </article>
  );
}

export function Conversation({
  runs,
  assets,
  select,
}: {
  runs: Run[];
  assets: Asset[];
  select: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const last = runs.at(-1)!;
  useEffect(() => {
    ref.current?.lastElementChild?.scrollIntoView({ block: "start" });
  }, [last.id]);
  return (
    <div className="conversation" ref={ref}>
      {runs.map((r, index) => (
        <Turn
          key={r.id}
          run={r}
          version={index + 1}
          latest={last === r}
          assets={assets}
          select={select}
        />
      ))}
    </div>
  );
}

export function Preview({
  applyCuts,
  busy,
  run,
  assets,
  latest,
  versions,
  select,
}: {
  run: Run;
  assets: Asset[];
  latest: boolean;
  versions: Run[];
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
  return (
    <section className="preview">
      <div className="preview-tools">
        <div className="toggle">
          <button aria-pressed={original} onClick={() => switchView(true)}>
            Before
          </button>
          <button
            disabled={!hasEdit}
            aria-pressed={!original}
            onClick={() => switchView(false)}
          >
            {done ? "After" : "Preview"}
          </button>
        </div>
        <div className="spacer" />
        {versions.length > 1 && (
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
                  {index === versions.length - 1
                    ? "Latest"
                    : "Version " + (index + 1)}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
        )}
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
          <a className="export" href={media(run.id, "download")}>
            <Download />
            Export
          </a>
        )}
      </div>
      <div className="screen">
        <video
          key={src}
          poster={original ? media(run.sourceIds[source], "poster") : undefined}
          src={src}
          controls
          playsInline
          preload="auto"
          ref={player}
          onLoadedMetadata={(event) => {
            const pending = pendingSeek.current;
            if (!pending) return;
            pendingSeek.current = null;
            const video = event.currentTarget;
            video.currentTime = Math.min(pending.time, video.duration);
            if (pending.play) void video.play().catch(() => {});
          }}
          aria-label="Video preview"
        />
        {working && (
          <div className="processing">
            <Wave />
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
            {timeline && !original && done && (
              <Scrubber key={src} player={player} />
            )}
            <Timeline
              run={run}
              assets={assets}
              canEdit={done && latest && !busy}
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
