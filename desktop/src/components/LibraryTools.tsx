import { useEffect, useRef, useState } from "react";
import { Download, X, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  media,
  clock,
  durationOf,
  type Asset,
  type Brand,
  type EditOptions,
  type Run,
} from "../lib/studio";

export type Template = {
  id: string;
  name: string;
  prompt: string;
  options: EditOptions;
  effort: string;
};
export type Tool =
  "History" | "Templates" | "Brand kit" | "Publish" | "Soundtrack";

export function LibraryTools({
  tool,
  close,
  runs,
  selected,
  choose,
  brand,
  saveBrand,
  templates,
  apply,
  remove,
  assets,
  options,
  update,
}: {
  tool: Tool;
  close: () => void;
  runs: Run[];
  selected?: Run;
  choose: (id: string) => void;
  brand?: Brand;
  saveBrand: (b?: Brand) => void;
  templates: Template[];
  apply: (t: Template) => void;
  remove: (id: string) => void;
  assets: Asset[];
  options: EditOptions;
  update: (options: EditOptions) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [kit, setKit] = useState<Brand>(
    brand ?? { color: "#ffffff", font: "Arial", uppercase: false },
  );
  const [text, setText] = useState("");
  const [soundtrack, setSoundtrack] = useState(options.soundtrackId ?? "");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const ready =
    selected?.status === "completed"
      ? selected
      : runs.findLast((r) => r.status === "completed");
  return (
    <dialog
      className="library-tools"
      ref={ref}
      onCancel={close}
      aria-label={tool}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialog-content">
        <header>
          <h2>{tool}</h2>
          <button className="icon" title="Close" onClick={close}>
            <X />
          </button>
        </header>
        {tool === "History" &&
          runs.map((r, i) => (
            <button
              className="tool-row"
              key={r.id}
              onClick={() => {
                choose(r.id);
                close();
              }}
            >
              v{i + 1}
              <span>{r.prompt}</span>
              <small>{r.status}</small>
            </button>
          ))}
        {tool === "Templates" && (
          <>
            <p>
              {templates.length
                ? "Apply a saved brief to this video. Your footage stays attached."
                : "Save a completed edit as a template to use its brief and style again."}
            </p>
            {templates.map((t) => (
              <div className="template" key={t.id}>
                <button
                  className="tool-row"
                  onClick={() => {
                    apply(t);
                    close();
                  }}
                >
                  <span>{t.name}</span>
                  <small>{t.effort}</small>
                </button>
                <button
                  className="icon"
                  title="Remove template"
                  onClick={() => remove(t.id)}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
          </>
        )}
        {tool === "Brand kit" && (
          <>
            <p>Default caption treatment for this account on this device.</p>
            <div
              className="caption-example"
              style={{ color: kit.color, fontFamily: kit.font }}
            >
              {kit.uppercase ? "YOUR STORY" : "Your story"}
            </div>
            <label>
              Typeface
              <select
                value={kit.font}
                onChange={(e) =>
                  setKit({ ...kit, font: e.target.value as Brand["font"] })
                }
              >
                {["Arial", "SF Pro Display", "Verdana"].map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </label>
            <label>
              Caption color
              <input
                type="color"
                value={kit.color}
                onChange={(e) => setKit({ ...kit, color: e.target.value })}
              />
            </label>
            <label>
              All caps
              <input
                type="checkbox"
                checked={kit.uppercase}
                onChange={(e) =>
                  setKit({ ...kit, uppercase: e.target.checked })
                }
              />
            </label>
            <footer>
              <button
                className="soft"
                onClick={() => {
                  saveBrand();
                  close();
                }}
              >
                Reset
              </button>
              <button
                className="paper"
                onClick={() => {
                  saveBrand(kit);
                  close();
                }}
              >
                Save kit
              </button>
            </footer>
          </>
        )}
        {tool === "Soundtrack" && (
          <>
            <p>
              Use imported audio or a local video as the music bed. Filmrail
              loops it and lowers it under dialogue.
            </p>
            <label>
              Source
              <select
                value={soundtrack}
                onChange={(e) => setSoundtrack(e.target.value)}
              >
                <option value="">None</option>
                {assets
                  .filter((a) => a.hasAudio)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            </label>
            <button
              className="paper"
              onClick={() => {
                update({ ...options, soundtrackId: soundtrack || undefined });
                close();
              }}
            >
              Apply to next edit
            </button>
          </>
        )}
        {tool === "Publish" &&
          (ready ? (
            <>
              <p>
                Prepare v{runs.indexOf(ready) + 1} · {clock(durationOf(ready))}{" "}
                for posting. Your video stays local until you share it.
              </p>
              <textarea
                placeholder="Write a post…"
                aria-label="Post text"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <footer>
                <a className="soft" href={media(ready.id, "download")}>
                  <Download />
                  Save MP4
                </a>
                <button
                  className="soft"
                  disabled={!text}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(text);
                      toast.success("Post copied");
                    } catch {
                      toast.error("Clipboard unavailable");
                    }
                  }}
                >
                  Copy post
                </button>
                {typeof navigator.share === "function" && (
                  <button
                    className="paper"
                    onClick={async () => {
                      try {
                        const response = await fetch(media(ready.id, "final"), {
                          credentials: "include",
                        });
                        if (!response.ok) throw Error();
                        const files = [
                          new File([await response.blob()], "Filmrail.mp4", {
                            type: "video/mp4",
                          }),
                        ];
                        await navigator.share({ files, text });
                      } catch (e) {
                        if ((e as Error).name !== "AbortError")
                          toast.error(
                            "Sharing unavailable. Save the MP4 to post manually.",
                          );
                      }
                    }}
                  >
                    Share…
                  </button>
                )}
              </footer>
            </>
          ) : (
            <p>Open a finished video to prepare your post.</p>
          ))}
      </div>
    </dialog>
  );
}
