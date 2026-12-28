import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Ellipsis,
  Folder,
  FolderPlus,
  Files,
  HardDrive,
  Keyboard,
  PanelLeft,
  Plus,
  Search,
  Settings2,
  Upload,
  X,
} from "lucide-react";
import {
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
        {!photo && (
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
        <button onClick={create}>
          <Plus />
          New project<kbd>Alt N</kbd>
        </button>
        <button onClick={() => modal("search")}>
          <Search />
          Search<kbd>Ctrl K</kbd>
        </button>
        <button onClick={() => modal("skills")}>
          <Files />
          Editing skills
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
            {saved.filter((p) => !p.folderId).map(item)}
            {starters.map(item)}
          </div>
        )}
        <div className="section-name media-heading">
          <button aria-expanded={library} onClick={() => setLibrary(!library)}>
            <ChevronDown />
            Media
          </button>
          <button className="icon" title="Import media" onClick={upload}>
            <Upload />
          </button>
        </div>
        {library && (
          <div className="media-grid">
            {[...data.assets, ...samples].map((asset) => (
              <button
                key={asset.id}
                title={"Add " + asset.name}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("application/filmrail", asset.id);
                }}
                onClick={() => attach(asset)}
              >
                <img src={poster(asset)} alt={asset.name} draggable={false} />
                <time>{clock(asset.duration)}</time>
                <Plus />
              </button>
            ))}
          </div>
        )}
      </div>
      <button className="workspace" onClick={() => modal("settings")}>
        <span className="drive">
          <HardDrive />
        </span>
        Local workspace
        <div className="spacer" />
        <Settings2 />
      </button>
    </aside>
  );
}

export function Dialog({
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
  save: (name: string, folderId: string) => Promise<void>;
  defaults: DraftSettings;
}) {
  const project = typeof value === "object" ? value : null;
  const [name, setName] = useState(project?.name ?? "");
  const [folder, setFolder] = useState(project?.folderId ?? "");
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const title = project
    ? "Project settings"
    : value === "settings"
      ? "Local workspace"
      : value === "folder"
        ? "New folder"
        : value === "search"
          ? "Find a project"
          : "Editing guide";
  const results = [
    ...data.projects.map((p) => ({ ...p, saved: true })),
    ...starters,
  ].filter((p) => p.name.toLowerCase().includes(name.trim().toLowerCase()));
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
              phrase. Captions use English Whisper.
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
        ) : value === "settings" ? (
          <>
            <p>
              Footage and exports stay on this computer. Project details,
              prompts and activity are saved to Neon. Voice input uses your
              browser’s speech service.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                save(String(form.get("model")), String(form.get("effort")));
              }}
            >
              <label>
                Default AI model
                <select name="model" defaultValue={defaults.model}>
                  <option>MiniLM</option>
                  <option>BGE Small</option>
                </select>
              </label>
              <label>
                Default render effort
                <select name="effort" defaultValue={defaults.effort}>
                  <option>Low</option>
                  <option>Medium</option>
                  <option>High</option>
                </select>
              </label>
              <button className="primary">Save defaults</button>
            </form>
          </>
        ) : value === "search" ? (
          <>
            <input
              autoFocus
              type="search"
              placeholder="Search projects…"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            {results.map((p) => (
              <button
                key={p.id}
                className="result"
                onClick={() => {
                  open(p);
                  close();
                }}
              >
                <Clapperboard />
                {p.name}
              </button>
            ))}
            {!results.length && <p>No matching projects.</p>}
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
type DraftSettings = { model: string; effort: string };
