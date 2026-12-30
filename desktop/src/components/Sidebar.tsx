import type { Tool } from "./LibraryTools";
import { type Run, media } from "../lib/studio";
import {
  House,
  CalendarDays,
  Sparkles,
  Droplet,
  AudioLines,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Ellipsis,
  Folder,
  FolderPlus,
  Blocks,
  Grid2X2,
  List,
  Captions,
  LogOut,
  Keyboard,
  PanelLeft,
  Plus,
  Search,
  Settings2,
  Upload,
  X,
} from "lucide-react";
import {
  request,
  selectedModel,
  modelSettings,
  reasoningLevels,
  reasoningLabels,
  type ReasoningEffort,
  type Session,
  clock,
  poster,
  samples,
  starters,
  type Asset,
  type Project,
  type Tab,
  type Workspace,
} from "../lib/studio";

export type Modal =
  | "skills"
  | "preferences"
  | "folder"
  | "help"
  | "search"
  | "settings"
  | "subtitles"
  | Project
  | null;
export function Logo() {
  return (
    <svg
      width="29"
      height="26"
      viewBox="0 0 32 28"
      fill="currentColor"
      aria-hidden
    >
      <path d="M8 2h23l-3.5 6H4.5L8 2ZM4 11h19l-3.6 6H.5L4 11Zm0 9h9l-3.5 6H.5L4 20Z" />
    </svg>
  );
}

type Props = {
  tool: (tool: Tool) => void;
  versions: Run[];
  view: (id: string) => void;
  drop: (files: File[]) => void;
  home: () => void;
  attached: string[];
  tabs: Tab[];
  session: Session;
  subtitles: () => void;
  data: Workspace;
  toggle: () => void;
  create: () => void;
  open: (tab: Tab) => void;
  current: string;
  attach: (asset: Asset) => void;
  upload: () => void;
  modal: (value: Modal) => void;
};
export function Sidebar({
  tool,
  versions,
  view,
  drop,
  home,
  attached,
  tabs,
  session,
  subtitles,
  data,
  toggle,
  create,
  open,
  current,
  attach,
  upload,
  modal,
}: Props) {
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [grid, setGrid] = useState(true);
  const [local, setLocal] = useState(false);
  const projectAssets = new Set([
    ...attached,
    ...versions.flatMap((r) => [
      ...r.sourceIds,
      r.referenceId,
      r.options?.soundtrackId,
    ]),
  ]);
  const outputs = versions.filter((r) => r.status === "completed");
  const [showSamples, setShowSamples] = useState(false);
  const [library, setLibrary] = useState(true);
  const [projects, setProjects] = useState(true);
  function item(project: Tab) {
    const photo = project.initial?.sources[0];
    return (
      <div
        key={project.id}
        className={"project-row" + (project.id === current ? " selected" : "")}
      >
        <button onClick={() => open(project)} title={project.name}>
          {photo ? <img src={poster(photo)} alt="" /> : <Clapperboard />}
          <span>{project.name}</span>
        </button>
        {project.saved && (
          <button
            className="icon more"
            onClick={() => modal(project)}
            title="Project options"
          >
            <Ellipsis />
          </button>
        )}
      </div>
    );
  }
  const saved = data.projects.map((p) => ({ ...p, saved: true }));
  return (
    <aside>
      <div className="brand">
        <Logo />
        Filmrail
        <div className="spacer" />
        <button className="icon" title="Collapse sidebar" onClick={toggle}>
          <PanelLeft />
        </button>
      </div>
      <nav>
        <button onClick={() => modal("search")}>
          <Search />
          Search<kbd>Ctrl K</kbd>
        </button>
        <button onClick={create}>
          <Plus />
          New video<kbd>Alt N</kbd>
        </button>
        <button onClick={home}>
          <House />
          Home
        </button>
        <button onClick={() => tool("Publish")}>
          <CalendarDays />
          Publish
        </button>
        <button onClick={() => tool("Templates")}>
          <Sparkles />
          Templates
        </button>
        <button onClick={() => modal("skills")}>
          <Blocks />
          Skills
        </button>
        <button onClick={() => tool("Brand kit")}>
          <Droplet />
          Brand kit
        </button>
      </nav>
      <div className="side-scroll">
        <div className="section-name">
          <button
            aria-expanded={projects}
            onClick={() => setProjects(!projects)}
          >
            <ChevronDown />
            Projects
          </button>
          <button
            className="icon"
            onClick={() => modal("folder")}
            title="New folder"
          >
            <FolderPlus />
          </button>
        </div>
        {projects && (
          <div className="project-list">
            {tabs.filter((t) => !t.saved && !t.initial).map(item)}
            {data.folders.map((f) => {
              const closed = collapsed.includes(f.id);
              const children = saved.filter((p) => p.folderId === f.id);
              return (
                <div key={f.id}>
                  <button
                    className="folder"
                    aria-expanded={!closed}
                    onClick={() =>
                      setCollapsed(
                        closed
                          ? collapsed.filter((id) => id !== f.id)
                          : [...collapsed, f.id],
                      )
                    }
                  >
                    <Folder />
                    <span>{f.name}</span>
                    <ChevronRight />
                  </button>
                  {!closed && (
                    <div className="nested">
                      {children.length ? (
                        children.map(item)
                      ) : (
                        <small>Move projects here from their menu.</small>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            <small className="videos-label">Videos</small>
            {saved.filter((p) => !p.folderId).map(item)}
            <button
              className={
                "folder" +
                (starters.some((p) => p.id === current) ? " selected" : "")
              }
              aria-expanded={showSamples}
              onClick={() => setShowSamples(!showSamples)}
            >
              <Folder />
              <span>Sample projects</span>
              <ChevronRight />
            </button>
            {showSamples && <div className="nested">{starters.map(item)}</div>}
          </div>
        )}
        <div className="section-name media-heading">
          <button aria-expanded={library} onClick={() => setLibrary(!library)}>
            <ChevronDown />
            Media
          </button>
          <div className="spacer" />
          <button
            className="icon"
            title={grid ? "List view" : "Grid view"}
            aria-label="Show media as grid"
            aria-pressed={grid}
            onClick={() => setGrid(!grid)}
          >
            {grid ? <List /> : <Grid2X2 />}
          </button>
          {data.assets.some((a) => a.width !== 0) && (
            <button
              className="icon"
              title="Import SRT or VTT subtitles"
              onClick={subtitles}
            >
              <Captions />
            </button>
          )}
          <button className="icon" title="Import media" onClick={upload}>
            <Upload />
          </button>
        </div>
        <div className="media-scope">
          <div className="toggle">
            <button aria-pressed={!local} onClick={() => setLocal(false)}>
              Global
            </button>
            <button aria-pressed={local} onClick={() => setLocal(true)}>
              Project
            </button>
          </div>
          <button
            className="icon"
            title="Soundtrack"
            onClick={() => tool("Soundtrack")}
          >
            <AudioLines />
          </button>
        </div>
        {library && (
          <div className={grid ? "media-grid" : "media-list"}>
            {[...data.assets, ...samples]
              .filter((a) => !local || projectAssets.has(a.id))
              .map((asset) => (
                <button
                  key={asset.id}
                  title={
                    (attached.includes(asset.id)
                      ? "Already attached · "
                      : "Add ") + asset.name
                  }
                  aria-disabled={attached.includes(asset.id)}
                  aria-label={
                    (attached.includes(asset.id) ? "Attached " : "Add ") +
                    asset.name
                  }
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData("application/filmrail", asset.id);
                  }}
                  onClick={() => {
                    if (!attached.includes(asset.id)) attach(asset);
                  }}
                >
                  {asset.width === 0 ? (
                    <span className="audio-asset">
                      <AudioLines />
                    </span>
                  ) : (
                    <img
                      src={poster(asset)}
                      alt={asset.name}
                      draggable={false}
                    />
                  )}
                  {!grid && <span>{asset.name}</span>}
                  <time>{clock(asset.duration)}</time>
                  {attached.includes(asset.id) ? (
                    <Check className="media-check" />
                  ) : grid ? (
                    <Plus />
                  ) : null}
                </button>
              ))}
          </div>
        )}
        {local && !projectAssets.size && (
          <small>Attach footage to see it here.</small>
        )}
        {!!outputs.length && (
          <details className="outputs">
            <summary>Made by the AI · {outputs.length}</summary>
            {outputs.map((r) => (
              <button key={r.id} onClick={() => view(r.id)}>
                <video
                  muted
                  preload="metadata"
                  src={media(r.id, "final") + "#t=0.1"}
                />
                Version {versions.indexOf(r) + 1}
              </button>
            ))}
          </details>
        )}
      </div>
      <button
        className="drop-import"
        onClick={upload}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          drop(Array.from(e.dataTransfer.files));
        }}
      >
        <Plus />
        Drop files or click to import
      </button>
      <button className="workspace" onClick={() => modal("settings")}>
        <span className="drive">{session.email.slice(0, 1).toUpperCase()}</span>
        <span className="identity">
          <strong title={session.email}>{session.email}</strong>
          <small>{session.connected.join(" · ")} connected</small>
        </span>
        <Settings2 />
      </button>
    </aside>
  );
}

export function Dialog({
  session,
  disconnect,
  value,
  data,
  close,
  open,
  save,
  defaults,
}: {
  value: NonNullable<Modal>;
  data: Workspace;
  close: () => void;
  open: Props["open"];
  save: (
    name: string,
    folderId: string,
    reasoningEffort?: ReasoningEffort,
    gptModel?: string,
  ) => Promise<void>;
  defaults: DraftSettings;
  session: Session;
  disconnect: () => Promise<void>;
}) {
  const project = typeof value === "object" ? value : null;
  const [name, setName] = useState(project?.name ?? "");
  const [folder, setFolder] = useState(project?.folderId ?? "");
  const [codex, setCodex] = useState(() =>
    modelSettings(
      session.codexModels,
      defaults.gptModel,
      defaults.reasoningEffort,
    ),
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const title = project
    ? "Project settings"
    : value === "settings"
      ? "Account settings"
      : value === "subtitles"
        ? "Import subtitles"
        : value === "folder"
          ? "New folder"
          : value === "search"
            ? "Find a project"
            : "Editing guide";
  const [highlight, setHighlight] = useState(0);
  const results: Tab[] =
    value === "search"
      ? [
          ...data.projects.map((p) => ({ ...p, saved: true })),
          ...starters,
        ].filter((p) =>
          p.name.toLowerCase().includes(name.trim().toLowerCase()),
        )
      : [];
  const active = results[highlight];
  useEffect(() => {
    if (active)
      document
        .getElementById("result-" + active.id)
        ?.scrollIntoView({ block: "nearest" });
  }, [active?.id]);
  function choose(tab: Tab) {
    open(tab);
    close();
  }
  return (
    <dialog
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
      aria-label={title}
    >
      <div className="dialog-content">
        <header>
          <h2>{title}</h2>
          <button className="icon" onClick={close} title="Close">
            <X />
          </button>
        </header>
        {value === "help" ? (
          <>
            <p>
              Choose footage from Media or drop a video. Clips play in
              attachment order. A reference guides framing, duration and color.
              Silent montages also follow its cuts.
            </p>
            <p>
              Try “Make a 12 second vertical cut with a warm grade and a fade”
              or “Remove pauses and add captions.”
            </p>
            <p>
              Choose Edit for Reels or Shorts, one or two words per caption, and
              camera motion. Try “Zoom on impact lines” or quote a spoken
              phrase. Filmrail reads existing subtitles first, then transcribes
              speech offline when timing is needed.
            </p>
            <p>
              For B-roll, attach your main video first, then named cutaways. Ask
              for “B-roll and sound effects” to keep the main audio and add
              quiet transitions. Use Timeline to trim, split and reorder clips.
            </p>
            <p>
              Send a change during a render to replace that version. Previous
              edits stay in the conversation.
            </p>
            <div className="shortcut">
              <Keyboard />
              Send edit <kbd>Enter</kbd> New line <kbd>Shift Enter</kbd>
            </div>
          </>
        ) : value === "subtitles" ? (
          <>
            <p>
              Imported subtitles override embedded text and automatic
              transcription. Filmrail divides each imported cue evenly between
              its words.
            </p>
            <form
              onChange={() => {
                setMessage("");
                setError("");
              }}
              onSubmit={async (e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                setSaving(true);
                setError("");
                try {
                  const file = form.get("file") as File;
                  if (file.size > 120000)
                    throw Error("Choose a subtitle file under 120 KB.");
                  const { words } = await request<{ words: number }>(
                    "/assets/" + form.get("clip") + "/subtitles",
                    { text: await file.text() },
                    "PUT",
                  );
                  setMessage(
                    words +
                      " words imported. Ask for captions or an impact zoom in the next edit.",
                  );
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setSaving(false);
                }
              }}
            >
              <label>
                Source clip
                <select name="clip">
                  {data.assets
                    .filter((a) => a.width !== 0)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Subtitle file
                <input name="file" type="file" accept=".vtt,.srt" required />
              </label>
              {error && <p role="alert">{error}</p>}
              {message && <p role="status">{message}</p>}
              <button className="primary" disabled={saving}>
                {saving ? "Importing…" : "Import subtitles"}
              </button>
            </form>
          </>
        ) : value === "settings" ? (
          <>
            <p>
              <strong className="account-email">{session.email}</strong>
              Footage and exports stay on this computer. Project details,
              prompts and activity are saved to Neon. Voice input uses your
              browser’s speech service.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                save(
                  String(form.get("model")),
                  String(form.get("effort")),
                  codex.reasoningEffort,
                  codex.gptModel,
                );
              }}
            >
              <label>
                Default editor
                <select name="model" defaultValue={defaults.model}>
                  {session.connected.map((model) => (
                    <option key={model}>{model}</option>
                  ))}
                </select>
              </label>
              {session.connected.includes("Codex") && (
                <>
                  <label>
                    Default GPT model
                    <select
                      name="gptModel"
                      value={codex.gptModel ?? ""}
                      onChange={(e) =>
                        setCodex(
                          modelSettings(
                            session.codexModels,
                            e.target.value,
                            codex.reasoningEffort,
                          ),
                        )
                      }
                    >
                      <option value="">Codex Auto</option>
                      {session.codexModels?.map((model) => (
                        <option key={model.model} value={model.model}>
                          {model.displayName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Default Codex reasoning
                    <select
                      name="reasoningEffort"
                      value={codex.reasoningEffort}
                      onChange={(e) =>
                        setCodex({
                          ...codex,
                          reasoningEffort: e.target.value as ReasoningEffort,
                        })
                      }
                    >
                      {reasoningLevels(
                        selectedModel(session.codexModels, codex.gptModel),
                      ).map((level) => (
                        <option key={level} value={level}>
                          {reasoningLabels[level]}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              <label>
                Default render quality
                <select name="effort" defaultValue={defaults.effort}>
                  <option>Low</option>
                  <option>Medium</option>
                  <option>High</option>
                </select>
              </label>
              <button className="primary">Save defaults</button>
            </form>
            <div className="account-footer">
              <p>Disconnecting leaves your desktop apps signed in.</p>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await disconnect();
                  } catch (e) {
                    setError((e as Error).message);
                    setSaving(false);
                  }
                }}
              >
                <LogOut />
                Disconnect
              </button>
            </div>
            {error && <p role="alert">{error}</p>}
          </>
        ) : value === "search" ? (
          <>
            <input
              autoFocus
              role="combobox"
              aria-autocomplete="list"
              aria-expanded="true"
              aria-controls="project-results"
              aria-label="Search projects"
              aria-activedescendant={active ? "result-" + active.id : undefined}
              type="text"
              autoComplete="off"
              placeholder="Search projects…"
              value={name}
              onChange={(e) => {
                setHighlight(0);
                setName(e.target.value);
              }}
              onKeyDown={(e) => {
                if (!results.length || e.nativeEvent.isComposing) return;
                if (e.key === "Enter" && active) {
                  e.preventDefault();
                  choose(active);
                }
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  setHighlight(
                    (i) =>
                      (i + (e.key === "ArrowDown" ? 1 : -1) + results.length) %
                      results.length,
                  );
                }
              }}
            />
            <div id="project-results" role="listbox" aria-label="Projects">
              {results.map((p) => (
                <button
                  key={p.id}
                  title={p.name}
                  role="option"
                  tabIndex={-1}
                  id={"result-" + p.id}
                  aria-selected={active === p}
                  className="result"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(p)}
                >
                  <Clapperboard />
                  <span>{p.name}</span>
                  <small>
                    {p.initial
                      ? "Sample"
                      : data.folders.find((f) => f.id === p.folderId)?.name}
                  </small>
                </button>
              ))}
              {!results.length && <p role="status">No matching projects.</p>}
            </div>
            <div className="search-hint">
              <kbd>↑ ↓</kbd> Select <kbd>Enter</kbd> Open <kbd>Esc</kbd> Close
            </div>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save(name.trim(), folder).catch((err) => setError(err.message));
            }}
          >
            <label>
              Name
              <input
                autoFocus
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            {project && (
              <label>
                Folder
                <select
                  value={folder}
                  onChange={(e) => setFolder(e.target.value)}
                >
                  <option value="">No folder</option>
                  {data.folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={!name.trim()}>
              {project ? "Save changes" : "Create folder"}
            </button>
          </form>
        )}
      </div>
    </dialog>
  );
}
type DraftSettings = {
  model: string;
  effort: string;
  gptModel?: string;
  reasoningEffort?: ReasoningEffort;
};
