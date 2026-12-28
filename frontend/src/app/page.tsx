"use client";
import { useState, useRef, useEffect, useCallback } from "react";
import {
  CircleHelp,
  Clapperboard,
  LoaderCircle,
  PanelLeft,
  Plus,
  UploadCloud,
  X,
  Ellipsis,
  AlertCircle,
} from "lucide-react";
import { MotionConfig } from "motion/react";
import { AccountGate } from "../components/Account";
import { Composer, FilmStack } from "../components/Composer";
import { Dialog, Sidebar, type Modal } from "../components/Sidebar";
import { Conversation, Preview } from "../components/Editor";
import { EditSettings } from "../components/EditSettings";
import {
  api,
  activeModel,
  type Session,
  emptyDraft,
  importAsset,
  original,
  receiveUpdate,
  request,
  samples,
  type Asset,
  type Draft,
  type Project,
  type Run,
  type SourceRange,
  type Tab,
  type Workspace,
} from "../lib/studio";

const blank = (id: string): Tab => ({ id, name: "Untitled project" });
const empty: Workspace = { projects: [], folders: [], assets: [] };
type Defaults = Pick<Draft, "model" | "effort">;
export default function Page() {
  return (
    <AccountGate>
      {(session, disconnect) => (
        <Studio key={session.id} session={session} disconnect={disconnect} />
      )}
    </AccountGate>
  );
}
function Studio({
  session,
  disconnect,
}: {
  session: Session;
  disconnect: () => Promise<void>;
}) {
  const initialDefaults = { model: session.preferred, effort: "Medium" };
  const storageKey = "filmrail-defaults-" + session.id;
  const [data, setData] = useState<Workspace>(empty);
  const [tabs, setTabs] = useState<Tab[]>([blank("new")]);
  const [current, setCurrent] = useState("new");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [histories, setHistories] = useState<Record<string, Run[]>>({});
  const [selection, setSelection] = useState("");
  const [defaults, setDefaults] = useState<Defaults>(initialDefaults);
  const [modal, setModal] = useState<Modal>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<"reference" | "footage" | "library">("footage");
  const tab = tabs.find((t) => t.id === current)!;
  useEffect(() => {
    document
      .querySelector(".tab.active")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);
  const runs = histories[current] ?? [];
  const latest = runs.at(-1);
  const savedDraft = drafts[current] ??
    tab.initial ?? { ...emptyDraft(), ...defaults };
  const draft = {
    ...savedDraft,
    model: activeModel(session, savedDraft.model || defaults.model),
  };
  const working = latest?.status === "running";
  const preview = runs.find((r) => r.id === selection) ?? latest;
  const waiting = tab.saved && !histories[current];
  const update = (changes: Partial<Draft>) =>
    setDrafts((prev) => ({
      ...prev,
      [current]: { ...draft, ...prev[current], ...changes },
    }));

  const refresh = useCallback(async () => {
    try {
      setData(await request<Workspace>("/workspace"));
      setError("");
      setOffline(false);
    } catch (err) {
      setError((err as Error).message);
      setOffline(true);
    }
  }, []);
  useEffect(() => {
    refresh();
    setCollapsed(window.innerWidth <= 900);
    const saved = localStorage.getItem(storageKey);
    if (saved)
      try {
        const prefs = JSON.parse(saved);
        setDefaults({
          model: activeModel(session, prefs.model),
          effort: prefs.effort,
        });
      } catch {
        localStorage.removeItem(storageKey);
      }
  }, [refresh]);

  useEffect(() => {
    if (!tab.saved) return;
    const events = new EventSource(api + "/projects/" + current + "/events", {
      withCredentials: true,
    });
    events.onmessage = (event) => {
      const message = JSON.parse(event.data);
      setHistories((old) => ({
        ...old,
        [current]: receiveUpdate(old[current] ?? [], message),
      }));
      setOffline(false);
    };
    events.onerror = () => setOffline(true);
    return () => events.close();
  }, [current, tab.saved]);
  useEffect(() => {
    if (!latest || drafts[current]) return;
    update({
      model: activeModel(session, latest.model),
      effort: latest.effort,
      options: latest.options ?? emptyDraft().options,
    });
  }, [latest?.id, current]);

  function select(id: string) {
    setCurrent(id);
    setError("");
    setSelection("");
    if (window.innerWidth <= 900) setCollapsed(true);
  }
  function open(next: Tab) {
    if (busy) return;
    setTabs((old) =>
      old.some((t) => t.id === next.id) ? old : [...old, next],
    );
    select(next.id);
  }
  function create() {
    open(blank(crypto.randomUUID()));
  }
  function close(id: string) {
    if (busy) return;
    const remaining = tabs.filter((t) => t.id !== id);
    if (!remaining.length) remaining.push(blank(crypto.randomUUID()));
    setTabs(remaining);
    if (id === current) select(remaining.at(-1)!.id);
  }
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (modal || busy) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setModal("search");
      }
      if (e.altKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        create();
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [modal, busy]);

  async function save(name: string, folderId: string) {
    if (modal === "settings") {
      const settings = { model: name, effort: folderId };
      setDefaults(settings);
      localStorage.setItem(storageKey, JSON.stringify(settings));
      if (!latest) update(settings);
    } else if (modal === "folder") {
      const folder = await request<Project>("/folders", { name });
      setData((old) => ({ ...old, folders: [...old.folders, folder] }));
    } else if (modal && typeof modal === "object") {
      const p = await request<Project>(
        "/projects/" + modal.id,
        { name, folderId: folderId || null },
        "PATCH",
      );
      setData((old) => ({
        ...old,
        projects: old.projects.map((row) => (row.id === p.id ? p : row)),
      }));
      setTabs((old) =>
        old.map((t) => (t.id === p.id ? { ...p, saved: true } : t)),
      );
    }
    setModal(null);
  }
  function attach(assets: Asset[]) {
    const additions = assets.filter(
      (asset) =>
        !draft.sources.some((a) => asset.id === a.id) &&
        !latest?.sourceIds.includes(asset.id),
    );
    if (busy) return;
    if (!additions.length) return setError("This clip is already attached.");
    if (
      draft.sources.length +
        additions.length +
        (latest?.sourceIds.length || 0) >
      12
    )
      return setError("An edit supports up to 12 clips.");
    update({ sources: [...draft.sources, ...additions] });
    setError("");
    if (window.innerWidth <= 900) setCollapsed(true);
  }
  function pick(kind: typeof target.current) {
    target.current = kind;
    input.current!.multiple = kind !== "reference";
    input.current!.click();
  }
  async function upload(files: File[], kind: typeof target.current) {
    if (!files.length || busy) return;
    setBusy(true);
    setError("");
    try {
      const uploaded: Asset[] = [];
      for (const f of files) {
        if (f.size > 1024 ** 3) throw Error("Select clips smaller than 1 GB.");
        const asset = await importAsset(f);
        setData((prev) => ({ ...prev, assets: [asset, ...prev.assets] }));
        uploaded.push(asset);
      }
      if (kind === "reference") update({ reference: uploaded[0] });
      if (kind === "footage") attach(uploaded);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(cuts?: SourceRange[] | null) {
    if (busy) return;
    if (!latest && !draft.sources.length) {
      pick("footage");
      return;
    }
    const prompt =
      draft.prompt.trim() ||
      (cuts === undefined
        ? ""
        : cuts
          ? "Apply timeline edits"
          : "Reset to automatic cuts");
    if (!prompt) {
      setError("Describe the edit you want to make.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const sourceIds = [...(latest?.sourceIds ?? [])];
      for (const asset of draft.sources) {
        if (!asset.sample) {
          sourceIds.push(asset.id);
          continue;
        }
        const response = await fetch(original(asset));
        if (!response.ok) throw Error("Sample clip unavailable.");
        const uploaded = await importAsset(
          new File([await response.blob()], asset.name, { type: "video/mp4" }),
        );
        sourceIds.push(uploaded.id);
        setData((prev) => ({ ...prev, assets: [uploaded, ...prev.assets] }));
      }
      const name = tab.initial
        ? tab.name
        : draft.prompt.trim().split(/\s+/).slice(0, 5).join(" ").slice(0, 60);
      const project = tab.saved
        ? tab
        : await request<Project>("/projects", {
            name: tab.initial ? name + " edit" : name,
          });
      const run = await request<Run>("/projects/" + project.id + "/runs", {
        sourceIds,
        referenceId: draft.reference?.id ?? latest?.referenceId ?? null,
        model: draft.model,
        effort: draft.effort,
        prompt,
        options: {
          ...draft.options,
          ranges:
            cuts === undefined
              ? draft.sources.length
                ? undefined
                : latest?.options?.ranges
              : (cuts ?? undefined),
        },
      });
      setHistories((old) => ({
        ...old,
        [project.id]: receiveUpdate(old[project.id] ?? [], { run }),
      }));
      setDrafts((old) => {
        const next = { ...old };
        delete next[current];
        next[project.id] = {
          ...emptyDraft(),
          options: draft.options,
          model: draft.model,
          effort: draft.effort,
        };
        return next;
      });
      setTabs((old) =>
        old.map((t) => (t.id === current ? { ...project, saved: true } : t)),
      );
      setData((old) => ({
        ...old,
        projects: [project, ...old.projects.filter((p) => p.id !== project.id)],
      }));
      select(project.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const composer = (
    <Composer
      models={session.connected}
      preferences={() => setModal("preferences")}
      key={current}
      draft={draft}
      update={update}
      compact={!!latest}
      working={working}
      busy={busy}
      pick={(ref) => pick(ref ? "reference" : "footage")}
      submit={() => submit()}
      report={setError}
    />
  );
  return (
    <MotionConfig reducedMotion="user">
      <main className={collapsed ? "collapsed" : ""}>
        <input
          ref={input}
          hidden
          type="file"
          accept="video/*"
          onChange={(e) => {
            upload(Array.from(e.target.files || []), target.current);
            e.target.value = "";
          }}
        />
        {!collapsed && (
          <>
            <button
              className="backdrop"
              aria-label="Close sidebar"
              onClick={() => setCollapsed(true)}
            />
            <Sidebar
              session={session}
              subtitles={() => setModal("subtitles")}
              data={data}
              toggle={() => setCollapsed(true)}
              current={current}
              open={open}
              create={create}
              upload={() => pick("library")}
              attach={(asset) => attach([asset])}
              modal={setModal}
            />
          </>
        )}
        <div className="studio">
          <header className="tabs">
            {collapsed && (
              <button
                className="icon"
                title="Show sidebar"
                onClick={() => setCollapsed(false)}
              >
                <PanelLeft />
              </button>
            )}
            <div className="tab-list">
              {tabs.map((t) => (
                <div
                  key={t.id}
                  className={"tab" + (current === t.id ? " active" : "")}
                >
                  <button
                    title={t.name}
                    onClick={() => {
                      if (!busy) select(t.id);
                    }}
                  >
                    <Clapperboard />
                    <span>{t.name}</span>
                  </button>
                  <button
                    title={"Close " + t.name}
                    className="icon"
                    onClick={() => close(t.id)}
                  >
                    <X />
                  </button>
                </div>
              ))}
            </div>
            <button title="New project tab" className="icon" onClick={create}>
              <Plus />
            </button>
            <div className="spacer" />
            {tab.saved && (
              <button
                className="icon"
                title="Project options"
                onClick={() => setModal(tab)}
              >
                <Ellipsis />
              </button>
            )}
            <button
              className="icon"
              title="Editing guide and shortcuts"
              onClick={() => setModal("help")}
            >
              <CircleHelp />
            </button>
          </header>
          <div
            className="workarea"
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node))
                setDragging(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const id = e.dataTransfer.getData("application/filmrail");
              const asset = [...data.assets, ...samples].find(
                (a) => a.id === id,
              );
              if (asset) attach([asset]);
              else upload(Array.from(e.dataTransfer.files), "footage");
            }}
          >
            {waiting ? (
              <div className="loading">
                <LoaderCircle className="spin" />
                Loading project…
              </div>
            ) : latest && preview ? (
              <div className="editor">
                <div className="chat">
                  <Conversation
                    runs={runs}
                    assets={data.assets}
                    select={setSelection}
                  />
                  {composer}
                </div>
                <Preview
                  applyCuts={submit}
                  busy={busy}
                  run={preview}
                  key={preview.id}
                  assets={data.assets}
                  latest={latest === preview}
                  reset={() => setSelection("")}
                />
              </div>
            ) : (
              <section className="home">
                <div className="center">
                  <FilmStack />
                  <h1>What are we editing?</h1>
                  {composer}
                </div>
              </section>
            )}
            {dragging && (
              <div className="dropping">
                <UploadCloud />
                Drop footage here
              </div>
            )}
            {(offline || error) && (
              <div role="alert" className="toast">
                <AlertCircle />
                {error || "Workspace disconnected."}
                {offline && <button onClick={refresh}>Retry</button>}
                <button
                  className="icon"
                  onClick={() => {
                    setError("");
                    setOffline(false);
                  }}
                  title="Dismiss"
                >
                  <X />
                </button>
              </div>
            )}
          </div>
        </div>
        {modal === "skills" || modal === "preferences" ? (
          <EditSettings
            files={modal === "skills"}
            initial={draft.options}
            close={() => setModal(null)}
            apply={(options) => update({ options })}
          />
        ) : (
          modal && (
            <Dialog
              session={session}
              disconnect={disconnect}
              defaults={{
                ...defaults,
                model: activeModel(session, defaults.model),
              }}
              value={modal}
              close={() => setModal(null)}
              data={data}
              open={open}
              save={save}
            />
          )
        )}
      </main>
    </MotionConfig>
  );
}
