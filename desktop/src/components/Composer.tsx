import { useRef, useState, useEffect } from "react";
import {
  ArrowUp,
  Brain,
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
  selectedModel,
  modelSettings,
  reasoningLabels,
  reasoningLevels,
  type ReasoningEffort,
  type Session,
  poster,
  starters,
  clock,
  type Tab,
  type Draft,
  type Asset,
} from "../lib/studio";

type Selector = "model" | "effort" | "reasoningEffort";
const renderSize: Record<string, string> = {
  Low: "854 px",
  Medium: "1280 px",
  High: "1920 px",
};
const descriptions = {
  low: "Quick planning",
  medium: "Balance depth and speed",
  high: "Complex edits",
  xhigh: "Deeper analysis",
  max: "Maximum depth",
  ultra: "Max with task delegation",
  persistent: "Long-running tasks",
};
type Props = {
  codexModels?: Session["codexModels"];
  models: string[];
  hasReference: boolean;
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
  codexModels = [],
  hasReference,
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
  const [menu, setMenu] = useState<Selector | null>(null);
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
  function attachment(asset: Asset) {
    return (
      <div className="attachment" key={asset.id}>
        <img alt="" src={poster(asset)} />
        <span title={asset.name}>{asset.name}</span>
        <button
          className="icon"
          title={"Remove " + asset.name}
          onClick={() =>
            update({ sources: draft.sources.filter((a) => a.id !== asset.id) })
          }
        >
          <X />
        </button>
      </div>
    );
  }
  function selector(key: Selector) {
    const level = draft.options.reasoningEffort ?? "auto";
    const title =
      key === "model"
        ? "AI model"
        : key === "effort"
          ? "Render quality"
          : "Codex reasoning effort";
    const reasoning = selectedModel(codexModels, draft.options.gptModel);
    const current =
      key === "reasoningEffort"
        ? level
        : key === "model" && draft.model === "Codex"
          ? (draft.options.gptModel ?? "Codex")
          : draft[key];
    const value =
      key === "reasoningEffort"
        ? reasoningLabels[level]
        : key === "effort"
          ? renderSize[current]
          : draft.model === "Codex"
            ? (reasoning?.displayName ?? current)
            : current;
    const choices =
      key === "model"
        ? [
            ...models.map((name) => ({
              id: name,
              label: name === "Codex" ? "Codex Auto" : name,
              detail:
                name === "Codex"
                  ? (selectedModel(codexModels)?.displayName ??
                    "ChatGPT account")
                  : "Claude Code account",
            })),
            ...codexModels.map((m) => ({
              id: m.model,
              label: m.displayName,
              detail: "",
            })),
          ]
        : key === "effort"
          ? Object.entries(renderSize).map(([label, detail]) => ({
              id: label,
              label,
              detail,
            }))
          : reasoningLevels(reasoning).map((id) => ({
              id,
              label: reasoningLabels[id],
              detail:
                id === "auto"
                  ? reasoning?.defaultLevel
                    ? "Model default · " +
                      reasoningLabels[reasoning.defaultLevel]
                    : "Model default"
                  : descriptions[id],
            }));
    return (
      <div className={"selector " + key}>
        <button
          title={title + " · " + value}
          aria-label={title + ", " + value}
          aria-expanded={key === menu}
          onClick={(event) => {
            trigger.current = event.currentTarget;
            setMenu(menu === key ? null : key);
          }}
        >
          {key === "model" ? (
            <Sparkles />
          ) : key === "reasoningEffort" ? (
            <Brain />
          ) : (
            <ChartNoAxesColumnIncreasing />
          )}
          <span>{value}</span>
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
                {title}
                {key === "reasoningEffort" && reasoning && (
                  <span>{reasoning.model}</span>
                )}
              </small>
              {choices.map(({ id, label, detail }) => (
                <button
                  key={id}
                  aria-pressed={current === id}
                  onClick={() => {
                    trigger.current?.focus();
                    if (key === "reasoningEffort")
                      update({
                        options: {
                          ...draft.options,
                          reasoningEffort: id as ReasoningEffort,
                        },
                      });
                    else if (key === "model" && id !== "Claude") {
                      const settings = modelSettings(
                        codexModels,
                        id === "Codex" ? undefined : id,
                        level,
                      );
                      update({
                        model: "Codex",
                        options: { ...draft.options, ...settings },
                      });
                    } else update({ [key]: id });
                    setMenu(null);
                  }}
                >
                  <span>
                    {label}
                    {detail && <small>{detail}</small>}
                  </span>
                  {current === id && <Check />}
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
          draft.sources.length > 0 && (
            <div className="attachments" ref={attachments}>
              {draft.sources.map((asset) => attachment(asset))}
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
            {!hasReference && (
              <button
                className="reference"
                title="Match a reference clip or a storyboard row"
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
          {draft.model === "Codex" && selector("reasoningEffort")}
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
              title="Match a reference clip or a storyboard row"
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
