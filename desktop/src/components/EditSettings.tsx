import { useEffect, useRef, useState } from "react";
import { FileUp, X } from "lucide-react";
import { request, type EditOptions } from "../lib/studio";

type Slot = "global" | "user-style";
const choices = {
  platform: {
    auto: "From prompt",
    original: "Original framing",
    reels: "Instagram Reels",
    shorts: "YouTube Shorts",
  },
  zoom: {
    auto: "From prompt",
    impact: "Impact lines",
    in: "Zoom in",
    out: "Zoom out",
    cycle: "Zoom in and out",
    off: "Off",
  },
  captions: {
    auto: "From prompt",
    one: "One word",
    two: "Up to two words",
    off: "Off",
  },
  priority: {
    auto: "Auto · platform first",
    style: "User style first",
    global: "Global first",
    off: "Skip skills",
  },
};
const labels = {
  platform: "Frame & safe zone",
  zoom: "Camera",
  captions: "Captions",
  priority: "Skill priority",
};

export function EditSettings({
  initial,
  files,
  apply,
  close,
}: {
  initial: EditOptions;
  files: boolean;
  apply: (options: EditOptions) => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [options, setOptions] = useState(initial);
  const [slot, setSlot] = useState<Slot | null>(files ? "global" : null);
  const [text, setText] = useState<Record<Slot, string> | null>(null);
  const [original, setOriginal] = useState<Record<Slot, string> | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    ref.current?.showModal();
    request<Record<Slot, string>>("/skills")
      .then((result) => {
        setText(result);
        setOriginal(result);
      })
      .catch((e) => setError(e.message));
  }, []);
  async function save() {
    setSaving(true);
    try {
      if (text)
        for (const key of ["global", "user-style"] as const) {
          if (text[key] !== original?.[key])
            await request("/skills/" + key, { content: text[key] }, "PUT");
        }
      apply(options);
      close();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }
  function change(content: string) {
    if (!slot || !text) return;
    if (content.length > 24000)
      return setError("Keep each skill under 24,000 characters.");
    setText({ ...text, [slot]: content });
    setError("");
  }
  return (
    <dialog
      ref={ref}
      className="edit-settings"
      aria-label="Editing preferences"
      onCancel={close}
    >
      <div className="dialog-content">
        <header>
          <h2>Editing preferences</h2>
          <button className="icon" title="Close" onClick={close}>
            <X />
          </button>
        </header>
        <div className="toggle">
          <button onClick={() => setSlot(null)} aria-pressed={!slot}>
            This edit
          </button>
          <button
            onClick={() => setSlot("global")}
            aria-pressed={slot === "global"}
          >
            Global skill
          </button>
          <button
            onClick={() => setSlot("user-style")}
            aria-pressed={slot === "user-style"}
          >
            User style
          </button>
        </div>
        {!slot ? (
          <>
            {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => (
              <label key={key}>
                {labels[key]}
                <select
                  value={options[key]}
                  onChange={(e) =>
                    setOptions({ ...options, [key]: e.target.value })
                  }
                >
                  {Object.entries(choices[key]).map(([value, name]) => (
                    <option key={value} value={value}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <p>
              Explicit controls override your prompt. Your prompt overrides the
              files. Auto favors matching platform rules, then your style.
            </p>
            <p>
              Try “Zoom in and out by 20% every 6 seconds” or “Make the zoom
              more intense.” Impact lines follow speech.
            </p>
          </>
        ) : (
          <>
            <p>
              {slot === "global"
                ? "Default directions across projects."
                : "Your personal editing preferences."}{" "}
              Write one edit per line. Use headings like <b>## Reels</b> or{" "}
              <b>## Shorts</b> to target a platform.
            </p>
            <textarea
              aria-label={slot + " skill file"}
              value={text?.[slot] ?? ""}
              disabled={!text}
              maxLength={24000}
              placeholder={
                "Natural colors\nClean dialogue\n\n## Reels\nTwo word captions\nZoom on impact lines"
              }
              onChange={(e) => change(e.target.value)}
            />
            <div className="skill-path">
              <code>{slot}/SKILL.md</code>
              <label>
                <FileUp />
                Import
                <input
                  disabled={!text}
                  type="file"
                  accept=".md,.txt,text/plain,text/markdown"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    if (file.size > 96000)
                      return setError(
                        "Choose a Markdown or text file under 24,000 characters.",
                      );
                    try {
                      change(await file.text());
                    } catch {
                      setError("Could not read this file.");
                    }
                  }}
                />
              </label>
            </div>
            <p>
              Saved for this account. Applied rules go to your editor. Clear the
              text and save to disable this file.
            </p>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={saving} onClick={save}>
          {saving ? "Saving…" : "Save preferences"}
        </button>
      </div>
    </dialog>
  );
}
