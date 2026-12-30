"use client";
import {
  LibraryTools,
  type Tool,
  type Template,
} from "../components/LibraryTools";
import {
  modelSettings,
  type ReasoningEffort,
  templateBrief,
  editDefaults,
  type Brand,
} from "../lib/studio";

import { useState, useRef, useEffect, useCallback } from "react";
import {
  AudioLines,
  SlidersHorizontal,
  History,
  CircleHelp,
  HardDrive,
  Clapperboard,
  LoaderCircle,
  PanelLeft,
  Plus,
  UploadCloud,
  X,
  Ellipsis,
} from "lucide-react";
import { toast } from "sonner";
import { MotionConfig } from "motion/react";
import { AccountGate } from "../components/Account";
import { ReferenceSettings } from "../components/ReferenceSettings";
import { Composer, FootageShelf } from "../components/Composer";
import { Dialog, Sidebar, type Modal } from "../components/Sidebar";
import { Conversation, Preview } from "../components/Editor";
import { StylePad } from "../components/StylePad";
import { EditSettings } from "../components/EditSettings";
import {
  api,
  activeModel,
  type Session,
  emptyDraft,
  importAsset,
  original,
  retryRequest,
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
type Defaults = Pick<Draft, "model" | "effort"> & {
  gptModel?: string;
  reasoningEffort?: ReasoningEffort;
};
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
  const [showStyle, setShowStyle] = useState(false);
  const [tool, setTool] = useState<Tool | null>(null);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [brand, setBrand] = useState<Brand>();
  const [modal, setModal] = useState<Modal>(null);
  const [busy, setBusy] = useState(false);
  const [reconnect, setReconnect] = useState(0);
  const report = (message: string) => {
    toast.error(message, { id: "edit-error", duration: 6000 });
  };
  const [dragging, setDragging] = useState(false);
  const [collapsed, setCollapsed] = useState(
    () => typeof window !== "undefined" && window.innerWidth <= 900,
  );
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
  const fresh = tab.initial ?? emptyDraft();
  const savedDraft = drafts[current] ?? {
    ...fresh,
    model: defaults.model,
    effort: defaults.effort,
    options: {
      gptModel: defaults.gptModel,
      reasoningEffort: defaults.reasoningEffort,
      ...fresh.options,
    },
  };
  const draft = {
    ...savedDraft,
    model: activeModel(session, savedDraft.model || defaults.model),
  };
  const working = latest?.status === "running";
  const preview = runs.find((r) => r.id === selection) ?? latest;
  const reference =
    draft.reference === null
      ? undefined
      : (draft.reference ??
        data.assets.find((a) => a.id === preview?.referenceId));
  const referenceChanged =
    (draft.reference === null ? !!preview?.referenceId : !!draft.reference) ||
    (!!reference &&
      JSON.stringify(draft.options.referenceStyle) !==
        JSON.stringify(preview?.options?.referenceStyle));
  const waiting = tab.saved && !histories[current];
  const update = (changes: Partial<Draft>) =>
    setDrafts((prev) => ({
      ...prev,
      [current]: { ...draft, ...prev[current], ...changes },
    }));

  const refresh = useCallback(async () => {
    try {
      setData(await request<Workspace>("/workspace"));
      toast.dismiss("workspace");
    } catch (err) {
      toast.error("Workspace unavailable", {
        id: "workspace",
        duration: Infinity,
        description: (err as Error).message,
        action: { label: "Retry", onClick: () => void refresh() },
      });
    }
  }, []);
  useEffect(() => {
    refresh();
    try {
      setTemplates(
        JSON.parse(localStorage.getItem(storageKey + "-templates") ?? "[]"),
      );
      setBrand(
        JSON.parse(localStorage.getItem(storageKey + "-brand") ?? "null") ??
          undefined,
      );
    } catch {
      report("Could not read saved templates or brand settings.");
    }
    const width = window.matchMedia("(max-width: 900px)");
    const resize = () => setCollapsed(width.matches);
    width.addEventListener("change", resize);
    const saved = localStorage.getItem(storageKey);
    if (saved)
      try {
        const prefs = JSON.parse(saved);
        setDefaults({
          model: activeModel(session, prefs.model),
          effort: prefs.effort,
          ...modelSettings(
            session.codexModels,
            prefs.gptModel,
            prefs.reasoningEffort,
          ),
        });
      } catch {
        localStorage.removeItem(storageKey);
      }
    return () => {
      width.removeEventListener("change", resize);
      toast.dismiss();
    };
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
      toast.dismiss("stream");
    };
    events.onerror = () =>
      toast.error("Live updates disconnected", {
        id: "stream",
        description: "Reconnecting to this project…",
        duration: Infinity,
        action: {
          label: "Retry now",
          onClick: () => setReconnect((n) => n + 1),
        },
      });
    return () => {
      events.close();
      toast.dismiss("stream");
    };
  }, [current, tab.saved, reconnect]);
  useEffect(() => {
    if (!latest || drafts[current]) return;
    update({
      model: activeModel(session, latest.model),
      effort: latest.effort,
      options: editDefaults(latest),
    });
  }, [latest?.id, current]);

  function select(id: string) {
    setCurrent(id);
    toast.dismiss("edit-error");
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
      if (tool || modal || busy || document.querySelector("dialog[open]"))
        return;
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
  }, [modal, busy, tool]);

  async function save(
    name: string,
    folderId: string,
    reasoningEffort?: ReasoningEffort,
    gptModel?: string,
  ) {
    if (modal === "settings") {
      const settings = {
        model: name,
        effort: folderId,
        reasoningEffort,
        gptModel,
      };
      setDefaults(settings);
      localStorage.setItem(storageKey, JSON.stringify(settings));
      if (!latest)
        update({
          model: name,
          effort: folderId,
          options: { ...draft.options, reasoningEffort, gptModel },
        });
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
    if (busy) return;
    const beds = assets.filter((a) => a.width === 0);
    if (beds.length) {
      update({ options: { ...draft.options, soundtrackId: beds[0].id } });
      if (beds.length > 1)
        toast.info(
          "Attached the first soundtrack. Other tracks are available in Media.",
        );
      if (beds.length === assets.length) return;
    }
    const additions = assets.filter(
      (asset) =>
        asset.width !== 0 &&
        !draft.sources.some((a) => asset.id === a.id) &&
        !preview?.sourceIds.includes(asset.id),
    );
    if (!additions.length) return report("This clip is already attached.");
    if (
      draft.sources.length +
        additions.length +
        (preview?.sourceIds.length || 0) >
      12
    )
      return report("An edit supports up to 12 clips.");
    update({ sources: [...draft.sources, ...additions] });
    toast.dismiss("edit-error");
    if (window.innerWidth <= 900) setCollapsed(true);
  }
  function pick(kind: typeof target.current) {
    target.current = kind;
    input.current!.multiple = kind !== "reference";
    input.current!.accept =
      kind === "reference" ? "video/*" : "video/*,audio/*";
    input.current!.click();
  }
  async function upload(files: File[], kind: typeof target.current) {
    if (!files.length || busy) return;
    const capacity =
      12 - draft.sources.length - (preview?.sourceIds.length ?? 0);
    if (
      kind === "footage" &&
      files.filter((f) => !f.type.startsWith("audio/")).length > capacity
    )
      return report(
        capacity
          ? "Choose up to " + capacity + " more clips."
          : "This edit already has 12 clips.",
      );
    const tooLarge = files.find((file) => file.size > 1024 ** 3);
    if (tooLarge) return report(tooLarge.name + " exceeds the 1 GB limit.");
    setBusy(true);
    toast.dismiss("edit-error");
    const uploaded: Asset[] = [];
    const id = toast.loading("Preparing import…");
    try {
      for (const file of files) {
        toast.loading(
          "Importing " + (uploaded.length + 1) + " of " + files.length,
          { id, description: file.name },
        );
        const asset = await importAsset(file);
        setData((prev) => ({ ...prev, assets: [asset, ...prev.assets] }));
        if (kind === "reference" && asset.width === 0)
          throw Error(
            "Audio imported into Media. Choose a video as the reference.",
          );
        uploaded.push(asset);
      }
      toast.success(
        kind === "reference"
          ? "Reference attached"
          : uploaded.length === 1
            ? "Clip imported"
            : uploaded.length + " clips imported",
        {
          id,
          description:
            uploaded.length === 1 ? uploaded[0].name : "Available in Media",
          duration: 2600,
        },
      );
    } catch (err) {
      const count = uploaded.length;
      toast.error(
        count ? "Imported " + count + " of " + files.length : "Import failed",
        {
          id,
          description: files[count].name + " · " + (err as Error).message,
          duration: 9000,
        },
      );
    } finally {
      if (uploaded.length && kind === "reference")
        update({
          reference: uploaded[0],
          options: { ...draft.options, referenceStyle: undefined },
        });
      if (uploaded.length && kind === "footage") attach(uploaded);
      setBusy(false);
    }
  }
  function chooseVersion(id: string) {
    const version = runs.find((r) => r.id === id) ?? latest;
    setSelection(id);
    update({
      options: editDefaults(version),
      marks: [],
      sources: [],
      reference: undefined,
    });
  }
  function saveTemplate() {
    if (!preview) return;
    const item = {
      id: crypto.randomUUID(),
      name: tab.name + " · v" + (runs.indexOf(preview) + 1),
      prompt: templateBrief(preview, runs),
      effort: preview.effort,
      options: {
        ...editDefaults(preview),
        referenceStyle: undefined,
        soundtrackId: undefined,
        stylePad:
          draft.options.stylePad ??
          preview.options?.appliedStyle ??
          preview.options?.stylePad,
      },
    };
    const next = [item, ...templates];
    localStorage.setItem(storageKey + "-templates", JSON.stringify(next));
    setTemplates(next);
    toast.success("Saved to Templates");
  }
  async function submit(cuts?: SourceRange[] | null, retry?: Run) {
    if (busy) return;
    if (!latest && !draft.sources.length) {
      pick("footage");
      return;
    }
    const prompt =
      retry?.prompt ||
      draft.prompt.trim() ||
      (cuts === undefined &&
      preview &&
      draft.options.soundtrackId !== preview.options?.soundtrackId
        ? "Update the soundtrack."
        : "") ||
      (cuts === undefined && draft.options.stylePad
        ? "Apply the selected edit style."
        : "") ||
      (cuts === undefined && referenceChanged
        ? draft.reference === null
          ? "Remove the reference style."
          : "Apply the reference style."
        : "") ||
      (cuts === undefined && draft.marks?.length
        ? "Zoom in on the marked areas."
        : "") ||
      (cuts === undefined
        ? ""
        : cuts
          ? "Apply timeline edits"
          : "Reset to automatic cuts");
    if (!prompt) {
      report("Describe the edit you want to make.");
      return;
    }
    setBusy(true);
    toast.dismiss("edit-error");
    try {
      const sourceIds = [...(preview?.sourceIds ?? [])];
      for (const asset of retry ? [] : draft.sources) {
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
        : prompt.trim().split(/\s+/).slice(0, 5).join(" ").slice(0, 60);
      const project = tab.saved
        ? tab
        : await request<Project>("/projects", {
            name: tab.initial ? name + " edit" : name,
          });
      const run = await request<Run>(
        "/projects/" + project.id + "/runs",
        retry
          ? retryRequest(retry)
          : {
              sourceIds,
              referenceId:
                draft.reference === null
                  ? null
                  : (draft.reference?.id ?? preview?.referenceId ?? null),
              model: draft.model,
              effort: draft.effort,
              prompt,
              options: {
                ...draft.options,
                gptModel:
                  draft.model === "Codex" ? draft.options.gptModel : undefined,
                reasoningEffort:
                  draft.model === "Codex"
                    ? draft.options.reasoningEffort
                    : undefined,
                brand: draft.options.brand ?? brand,
                marks: draft.marks,
                parentId:
                  preview?.status === "completed"
                    ? preview.id
                    : preview?.status === "failed"
                      ? preview.options?.parentId
                      : undefined,
                ranges:
                  cuts === undefined
                    ? draft.sources.length
                      ? undefined
                      : preview?.options?.ranges
                    : (cuts ?? undefined),
              },
            },
      );
      setHistories((old) => ({
        ...old,
        [project.id]: receiveUpdate(old[project.id] ?? [], { run }),
      }));
      setDrafts((old) => {
        const next = { ...old };
        delete next[current];
        next[project.id] = {
          ...emptyDraft(),
          options: { ...draft.options, stylePad: undefined },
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
      report((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const composer = (
    <>
      {reference && (
        <ReferenceSettings
          key={current + reference.id + (preview?.id ?? "")}
          asset={reference}
          disabled={busy}
          value={draft.options.referenceStyle}
          scenes={
            !referenceChanged ? preview?.options?.referenceScenes : undefined
          }
          save={(referenceStyle) =>
            update({ options: { ...draft.options, referenceStyle } })
          }
          remove={() =>
            update({
              reference: null,
              options: { ...draft.options, referenceStyle: undefined },
            })
          }
          replace={() => pick("reference")}
        />
      )}
      {draft.options.soundtrackId && (
        <button
          className="sound-chip"
          title="Remove soundtrack"
          onClick={() =>
            update({ options: { ...draft.options, soundtrackId: undefined } })
          }
        >
          <AudioLines />
          {data.assets.find((a) => a.id === draft.options.soundtrackId)?.name ??
            "Soundtrack"}
          <X />
        </button>
      )}
      <Composer
        models={session.connected}
        codexModels={session.codexModels}
        preferences={() => setModal("preferences")}
        key={current}
        draft={draft}
        hasReference={!!reference}
        update={update}
        compact={!!latest}
        working={working}
        busy={busy}
        pick={(ref) => pick(ref ? "reference" : "footage")}
        submit={() => submit()}
        report={report}
      />
    </>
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
              tool={setTool}
              versions={runs}
              view={chooseVersion}
              drop={(files) => upload(files, "library")}
              home={() => {
                const home = tabs.find((t) => !t.saved && !t.initial);
                if (home) select(home.id);
                else create();
              }}
              tabs={tabs}
              session={session}
              subtitles={() => setModal("subtitles")}
              data={data}
              attached={[
                ...(draft.options.soundtrackId
                  ? [draft.options.soundtrackId]
                  : []),
                ...(preview?.sourceIds ?? []),
                ...draft.sources.map((a) => a.id),
              ]}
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
                    aria-current={current === t.id ? "page" : undefined}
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
            <span
              className="local-media"
              title="Footage and exports stay on this computer"
            >
              <HardDrive />
              Local media
            </span>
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
                  <div className="chat-head">
                    <strong title={tab.name}>{tab.name}</strong>
                    <button
                      title="Version history"
                      className="icon"
                      onClick={() => setTool("History")}
                    >
                      <History />
                    </button>
                    <button title="New video" className="icon" onClick={create}>
                      <Plus />
                    </button>
                  </div>
                  <Conversation
                    selected={preview}
                    style={draft.options.stylePad}
                    change={(stylePad) =>
                      update({ options: { ...draft.options, stylePad } })
                    }
                    make={() => submit()}
                    save={saveTemplate}
                    busy={busy}
                    runs={runs}
                    assets={data.assets}
                    select={chooseVersion}
                  />
                  {preview.status === "failed" && !draft.prompt.trim() && (
                    <button
                      className="soft retry-edit"
                      disabled={busy}
                      onClick={() => submit(undefined, preview)}
                    >
                      Retry this edit
                    </button>
                  )}
                  {draft.marks?.length ? (
                    <div className="mark-list">
                      {draft.marks.map((m, i) => (
                        <button
                          key={i}
                          onClick={() =>
                            update({
                              marks: draft.marks?.filter((_, j) => j !== i),
                            })
                          }
                        >
                          Mark {i + 1} · {m.time.toFixed(2)}s
                          {m.end ? " – " + m.end.toFixed(2) + "s" : ""}
                          <X />
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {composer}
                </div>
                <Preview
                  marks={draft.marks ?? []}
                  mark={(m) => {
                    if ((draft.marks?.length ?? 0) >= 8)
                      return report("Use up to eight marks per change.");
                    update({ marks: [...(draft.marks ?? []), m] });
                    document
                      .querySelector<HTMLTextAreaElement>(".chat textarea")
                      ?.focus();
                  }}
                  post={() => setTool("Publish")}
                  applyCuts={submit}
                  busy={busy}
                  versions={runs}
                  select={chooseVersion}
                  run={preview}
                  key={preview.id}
                  assets={data.assets}
                />
              </div>
            ) : (
              <section className="home">
                <div className="center">
                  <h1>
                    {draft.sources.length
                      ? "How should we cut it?"
                      : "What are we editing?"}
                  </h1>
                  {composer}
                  <button
                    className="home-style"
                    aria-expanded={showStyle}
                    onClick={() => setShowStyle(!showStyle)}
                  >
                    <SlidersHorizontal />
                    Edit style{draft.options.stylePad ? " · Custom" : ""}
                  </button>
                  {showStyle && (
                    <StylePad
                      point={draft.options.stylePad}
                      change={(stylePad) =>
                        update({ options: { ...draft.options, stylePad } })
                      }
                      busy={busy}
                      make={() => submit()}
                      version={1}
                    />
                  )}
                  <FootageShelf
                    clips={draft.sources}
                    open={open}
                    busy={busy}
                    remove={(id) =>
                      update({
                        sources: draft.sources.filter((clip) => clip.id !== id),
                      })
                    }
                  />
                </div>
              </section>
            )}
            {dragging && (
              <div className="dropping">
                <UploadCloud />
                Drop footage here
              </div>
            )}
          </div>
        </div>
        {tool && (
          <LibraryTools
            tool={tool}
            close={() => setTool(null)}
            runs={runs}
            selected={preview}
            choose={chooseVersion}
            brand={brand}
            saveBrand={(b) => {
              if (b)
                localStorage.setItem(storageKey + "-brand", JSON.stringify(b));
              else localStorage.removeItem(storageKey + "-brand");
              setBrand(b);
              update({ options: { ...draft.options, brand: b } });
            }}
            assets={data.assets}
            options={draft.options}
            update={(options) => update({ options })}
            templates={templates}
            remove={(id) => {
              const next = templates.filter((t) => t.id !== id);
              localStorage.setItem(
                storageKey + "-templates",
                JSON.stringify(next),
              );
              setTemplates(next);
            }}
            apply={(template) =>
              update({
                prompt: template.prompt,
                effort: template.effort,
                options: template.options,
              })
            }
          />
        )}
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
