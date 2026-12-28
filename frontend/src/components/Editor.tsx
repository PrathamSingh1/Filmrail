import { useState, useRef, useEffect } from "react";
import { gsap } from "gsap";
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
  Sparkles,
} from "lucide-react";
import { motion } from "motion/react";
import {
  clock,
  media,
  poster,
  type Run,
  type Asset,
  type EditingEvent,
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
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      gsap.ticker.add(draw);
    return () => gsap.ticker.remove(draw);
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
  return (
    <details className={"action " + event.status}>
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
  assets,
  select,
}: {
  run: Run;
  latest: boolean;
  assets: Asset[];
  select: (id: string) => void;
}) {
  const [open, setOpen] = useState(latest);
  useEffect(() => {
    setOpen(latest);
  }, [latest]);
  return (
    <article className="turn">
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
        ) : (
          <Sparkles />
        )}
        <strong>{titles[run.status]}</strong>
        <span>{run.events.length} actions</span>
        <ChevronDown />
      </button>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: -3 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16 }}
        >
          {run.events.map((e) => (
            <Action key={e.id} event={e} run={run} />
          ))}
          {!latest && run.status === "completed" && (
            <button className="soft" onClick={() => select(run.id)}>
              View this version
            </button>
          )}
        </motion.div>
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
      {runs.map((r) => (
        <Turn
          key={r.id}
          run={r}
          latest={last === r}
          assets={assets}
          select={select}
        />
      ))}
    </div>
  );
}

export function Preview({
  run,
  assets,
  latest,
  reset,
}: {
  run: Run;
  assets: Asset[];
  latest: boolean;
  reset: () => void;
}) {
  const player = useRef<HTMLVideoElement>(null);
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
  const finished = run.events.filter(
    (e) => e.status === "completed" || e.status === "skipped",
  ).length;
  return (
    <section className="preview">
      <div className="preview-tools">
        <div className="toggle">
          <button aria-pressed={original} onClick={() => setBefore(true)}>
            Before
          </button>
          <button
            disabled={!hasEdit}
            aria-pressed={!original}
            onClick={() => setBefore(false)}
          >
            {done ? "After" : "Preview"}
          </button>
        </div>
        {!latest && <button onClick={reset}>Latest version</button>}
        <div className="spacer" />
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
          src={src}
          controls
          playsInline
          preload="auto"
          ref={player}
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
              onClick={() => setSource(i)}
            >
              <img alt={"Source " + (i + 1)} src={media(id, "poster")} />
            </button>
          ))}
        </div>
      )}
      <div className="stage" role="status">
        {working ? <ScanLine /> : <Film />}
        <span>
          {working ? active?.title || "Preparing edit…" : titles[run.status]}
        </span>
        <div className="spacer" />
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
          </button>
          {timeline && (
            <div className="segments">
              {run.timeline.map((clip, i) => {
                const asset = assets.find((a) => a.id === clip.assetId);
                return (
                  <button
                    key={i}
                    style={{
                      flex: clip.duration,
                      backgroundImage:
                        "url(" + media(clip.assetId, "poster") + ")",
                    }}
                    title={(asset?.name || "Clip") + " · " + clock(clip.offset)}
                    disabled={!done}
                    onClick={() => {
                      setBefore(false);
                      requestAnimationFrame(() => {
                        if (player.current)
                          player.current.currentTime = clip.offset;
                      });
                    }}
                  >
                    {clock(clip.duration)}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
