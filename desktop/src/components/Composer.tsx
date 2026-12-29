import { useRef, useState, useEffect } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  Paperclip,
  AudioLines,
  ChevronDown,
  Film,
  LoaderCircle,
  Mic,
  Plus,
  SlidersHorizontal,
  ChartNoAxesColumnIncreasing,
  Sparkles,
  X,
  Scissors,
  RectangleVertical,
  Clapperboard,
  Check,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import {
  poster,
  starters,
  clock,
  type Tab,
  type Draft,
  type Asset,
} from "../lib/studio";

type Props = {
  models: string[];
  preferences: () => void;
  draft: Draft;
  update: (change: Partial<Draft>) => void;
  compact: boolean;
  working: boolean;
  busy: boolean;
  pick: (reference: boolean) => void;
  submit: () => void;
  report: (error: string) => void;
};

type Speech = {
  lang: string;
  start: () => void;
  stop: () => void;
  onend: () => void;
  onerror: () => void;
  onresult: (e: { results: { transcript: string }[][] }) => void;
};

function VoiceInput({
  onText,
  report,
}: {
  onText: (text: string) => void;
  report: Props["report"];
}) {
  const speech = useRef<Speech | null>(null);
  const [listening, setListening] = useState(false);
  useEffect(() => () => speech.current?.stop(), []);
  function toggle() {
    if (listening) {
      speech.current?.stop();
      return;
    }
    const w = window as typeof window & {
      SpeechRecognition?: new () => Speech;
      webkitSpeechRecognition?: new () => Speech;
    };
    const Recognition = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Recognition)
      return report(
        "Voice input needs a browser with speech recognition, such as Chrome.",
      );
    const recognition = new Recognition();
    speech.current = recognition;
    recognition.lang = navigator.language;
    recognition.onresult = (e) => onText(e.results[0][0].transcript);
    recognition.onend = () => setListening(false);
    recognition.onerror = () =>
      report("Voice input unavailable. Check microphone access and try again.");
    recognition.start();
    setListening(true);
  }
  return (
    <button
      className={"icon mic" + (listening ? " recording" : "")}
      title={listening ? "Stop listening" : "Voice input"}
      onClick={toggle}
    >
      {listening ? <AudioLines /> : <Mic />}
    </button>
  );
}

const suggestions = [
  {
    label: "Remove silences",
    Icon: Scissors,
    text: "Remove long pauses, clean up the dialogue and keep the colors natural.",
  },
  {
    label: "Make a short",
    Icon: RectangleVertical,
    text: "Create a fast-paced 15 second vertical short with a slow zoom in.",
  },
  {
    label: "Cinematic edit",
    Icon: Clapperboard,
    text: "Create a cinematic widescreen edit with a fade in and out.",
  },
];

export function FootageShelf({
  clips,
  open,
  remove,
  busy,
}: {
  clips: Asset[];
  open: (tab: Tab) => void;
  remove: (id: string) => void;
  busy: boolean;
}) {
  const row = useRef<HTMLDivElement>(null);
  const previousCount = useRef(0);
  useEffect(() => {
    if (row.current && clips.length > previousCount.current)
      row.current.scrollLeft = row.current.scrollWidth;
    previousCount.current = clips.length;
  }, [clips.length]);
  const hasClips = clips.length > 0;
  return (
    <section
      className="shelf"
      aria-label={hasClips ? "Attached footage" : "Sample projects"}
    >
      <header>
        <h2>{hasClips ? "Footage" : "Start with a sample"}</h2>
        {hasClips && (
          <small role="status">
            {clips.length} {clips.length === 1 ? "clip" : "clips"} ·{" "}
            {clock(clips.reduce((total, clip) => total + clip.duration, 0))}
          </small>
        )}
      </header>
      <div className="shelf-row" ref={row}>
        {hasClips
          ? clips.map((clip) => (
              <div className="shot" key={clip.id}>
                <div className="still">
                  <img alt="" src={poster(clip)} />
                  <time>{clock(clip.duration)}</time>
                  <button
                    className="icon"
                    title={"Remove " + clip.name}
                    disabled={busy}
                    onClick={() => remove(clip.id)}
                  >
                    <X />
                  </button>
                </div>
                <span title={clip.name}>{clip.name}</span>
              </div>
            ))
          : starters.map((sample) => {
              const sources = sample.initial!.sources;
              return (
                <button
                  className="shot"
                  key={sample.id}
                  onClick={() => open(sample)}
                  disabled={busy}
                  title={"Open " + sample.name}
                >
                  <span className="still">
                    <img alt="" src={poster(sources[0])} />
                    <time>
                      {clock(
                        sources.reduce((total, a) => total + a.duration, 0),
                      )}
                    </time>
                  </span>
                  <span>
                    {sample.name}
                    <ArrowUpRight />
                  </span>
                </button>
              );
            })}
      </div>
    </section>
  );
}

export function Composer({
  models,
  preferences,
  draft,
  update,
  compact,
  working,
  busy,
  pick,
  submit,
  report,
}: Props) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const attachments = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = attachments.current;
    if (row) row.scrollLeft = row.scrollWidth;
  }, [draft.sources.length, draft.reference?.id]);
  const [menu, setMenu] = useState<"model" | "effort" | null>(null);
  useEffect(() => {
    if (!menu) return;
    function dismiss(event: Event) {
      if (!trigger.current?.parentElement?.contains(event.target as Node))
        setMenu(null);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [menu]);
  function attachment(asset: Asset, reference = false) {
    return (
      <div className="attachment" key={(reference ? "ref" : "src") + asset.id}>
        <img alt="" src={poster(asset)} />
        <span title={asset.name}>{reference ? "Reference" : asset.name}</span>
        <button
          className="icon"
          title={"Remove " + asset.name}
          onClick={() =>
            update(
              reference
                ? { reference: undefined }
                : { sources: draft.sources.filter((a) => a.id !== asset.id) },
            )
          }
        >
          <X />
        </button>
      </div>
    );
  }
  function selector(key: "model" | "effort") {
    const options =
      key === "model"
        ? models.map((name) => [
            name,
            name === "Codex" ? "ChatGPT account" : "Claude Code account",
          ])
        : [
            ["Low", "854 px"],
            ["Medium", "1280 px"],
            ["High", "1920 px"],
          ];
    return (
      <div className="selector">
        <button
          title={key === "model" ? "AI model" : "Render effort"}
          aria-expanded={key === menu}
          onClick={(event) => {
            trigger.current = event.currentTarget;
            setMenu(menu === key ? null : key);
          }}
        >
          {key === "model" ? <Sparkles /> : <ChartNoAxesColumnIncreasing />}
          <span>{draft[key]}</span>
          <ChevronDown />
        </button>
        <AnimatePresence>
          {key === menu && (
            <motion.div
              className="menu"
              initial={{ opacity: 0, y: 4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              style={{ transformOrigin: "bottom left" }}
              transition={{ duration: 0.14, ease: [0.23, 1, 0.32, 1] }}
            >
              <small>
                {key === "model" ? "Connected editors" : "Render effort"}
              </small>
              {options.map(([label, detail]) => (
                <button
                  key={label}
                  aria-pressed={draft[key] === label}
                  onClick={() => {
                    trigger.current?.focus();
                    update({ [key]: label });
                    setMenu(null);
                  }}
                >
                  <span>
                    {label}
                    <small>{detail}</small>
                  </span>
                  {draft[key] === label && <Check />}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }
  return (
    <>
      <div
        className={"composer" + (compact ? " compact" : "")}
        onKeyDown={(e) => {
          if (e.key === "Escape" && menu) {
            trigger.current?.focus();
            setMenu(null);
          }
        }}
      >
        {compact ? (
          (draft.sources.length > 0 || draft.reference) && (
            <div className="attachments" ref={attachments}>
              {draft.sources.map((asset) => attachment(asset))}
              {draft.reference && attachment(draft.reference, true)}
            </div>
          )
        ) : (
          <div className="import-tools">
            <button
              className="add-media"
              onClick={() => pick(false)}
              disabled={busy}
            >
              <Paperclip />
              {draft.sources.length ? "Add more" : "Add footage"}
            </button>
            <span className="drop-hint">or drop files here</span>
            <div className="spacer" />
            {draft.reference ? (
              attachment(draft.reference, true)
            ) : (
              <button
                className="reference"
                title="Match framing, color and duration"
                onClick={() => pick(true)}
                disabled={busy}
              >
                <Film />
                Reference
              </button>
            )}
          </div>
        )}
        <textarea
          aria-label="Edit instructions"
          ref={textarea}
          maxLength={2000}
          placeholder={
            compact
              ? working
                ? "Change something while I work…"
                : "Describe your next change…"
              : "Describe the edit you have in mind…"
          }
          value={draft.prompt}
          onFocus={() => setMenu(null)}
          onChange={(e) => update({ prompt: e.target.value })}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              if (!busy) submit();
            }
          }}
        />
        <div className="controls">
          {compact && (
            <button
              className="icon"
              title="Add footage"
              onClick={() => pick(false)}
            >
              <Plus />
            </button>
          )}
          {selector("model")}
          {selector("effort")}
          <button
            className="preferences"
            title="Editing preferences · framing, camera, captions and skills"
            onClick={preferences}
          >
            <SlidersHorizontal />
            <span>
              {draft.options.platform === "reels"
                ? "Reels"
                : draft.options.platform === "shorts"
                  ? "Shorts"
                  : "Edit settings"}
            </span>
          </button>
          <div className="spacer" />
          {compact && (
            <button
              className="reference"
              title="Match framing, color and duration. Silent montages also follow reference cuts."
              onClick={() => pick(true)}
            >
              <Film />
              <span>Reference</span>
            </button>
          )}
          <VoiceInput
            report={report}
            onText={(text) =>
              update({ prompt: (draft.prompt + " " + text).trim() })
            }
          />
          <button
            className="send"
            title={working ? "Redirect edit" : "Submit edit (Enter)"}
            disabled={busy}
            onClick={submit}
          >
            {busy ? <LoaderCircle className="spin" /> : <ArrowUp />}
          </button>
        </div>
      </div>
      {!compact && (
        <div className="suggestions">
          {suggestions.map(({ label, Icon, text }) => (
            <button
              key={label}
              onClick={() => {
                update({ prompt: text });
                textarea.current?.focus();
              }}
            >
              <Icon />
              {label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
