export const api = "";
export type Provider = "Codex" | "Claude";
export const reasoningLabels = {
  auto: "Auto",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max",
  ultra: "Ultra",
  persistent: "Persistent",
};
export type ReasoningEffort = keyof typeof reasoningLabels;
export type CodexModel = {
  model: string;
  displayName: string;
  isDefault: boolean;
  defaultLevel?: ReasoningEffort;
  levels: ReasoningEffort[];
};
export type Session = {
  codexModels?: CodexModel[];
  id: string;
  email: string;
  connected: Provider[];
  preferred: Provider;
};
export function activeModel(account: Session, model?: string) {
  return account.connected.find((name) => name === model) ?? account.preferred;
}
export type Project = { id: string; name: string; folderId?: string | null };
export type Asset = {
  id: string;
  name: string;
  duration: number;
  sample?: boolean;
  hasAudio?: boolean;
  width?: number;
  height?: number;
};
export type Workspace = {
  projects: Project[];
  folders: Project[];
  assets: Asset[];
};
export type SourceRange = { assetId: string; start: number; end: number };
export type StylePoint = { pace: number; effects: number };
export type Mark = {
  time: number;
  end?: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
};
export type Brand = {
  color: string;
  font: "Arial" | "SF Pro Display" | "Verdana";
  uppercase: boolean;
};
export type ReferenceStyle = {
  mode: "auto" | "graphic" | "footage" | "grade";
  board?: {
    time: number;
    count: number;
    x: number;
    y: number;
    width: number;
    height: number;
  };
};
export function selectedModel(models: CodexModel[] = [], id?: string) {
  return models.find((m) => (id ? m.model === id : m.isDefault));
}
export function modelSettings(
  models: CodexModel[] | undefined,
  id?: string,
  effort?: ReasoningEffort,
) {
  const selected = selectedModel(models, id);
  return {
    gptModel: id && selected ? id : undefined,
    reasoningEffort:
      effort &&
      reasoningLevels(selected ?? selectedModel(models)).includes(effort)
        ? effort
        : ("auto" as const),
  };
}
export function reasoningLevels(info?: CodexModel): ReasoningEffort[] {
  return [
    "auto",
    ...(info?.levels ?? (["low", "medium", "high", "xhigh"] as const)),
  ];
}
export type EditOptions = {
  gptModel?: string;
  reasoningEffort?: ReasoningEffort;
  referenceStyle?: ReferenceStyle;
  brand?: Brand;
  soundtrackId?: string;
  stylePad?: StylePoint;
  priority: "auto" | "style" | "global" | "off";
  platform: "auto" | "reels" | "shorts" | "original";
  zoom: "auto" | "impact" | "in" | "out" | "cycle" | "off";
  captions: "auto" | "one" | "two" | "off";
};
export type Draft = {
  marks?: Mark[];
  options: EditOptions;
  sources: Asset[];
  reference?: Asset | null;
  prompt: string;
  model: string;
  effort: string;
};
export type Tab = Project & { saved?: boolean; initial?: Draft };
export type EditingEvent = {
  id: string;
  projectId: string;
  runId: string;
  sequence: number;
  category:
    "LOOK" | "PLAN" | "CUT" | "ADD" | "AUDIO" | "COLOR" | "MOTION" | "EXPORT";
  title: string;
  description?: string;
  status: "pending" | "running" | "completed" | "failed" | "skipped";
  progress?: number;
  startedAt?: string;
  completedAt?: string;
};
export type Run = {
  options?: EditOptions & {
    referenceScenes?: {
      layout: string;
      start: number;
      accent: number[];
      base: number[];
    }[];
    ranges?: SourceRange[];
    marks?: Mark[];
    parentId?: string;
    appliedStyle?: StylePoint;
    decision?: {
      style: string;
      zoom: string;
      zoomPercent: number;
      cycleSeconds: number;
      clean: boolean;
      captions: boolean;
      mute: boolean;
      speed: number;
    };
  };
  id: string;
  projectId: string;
  prompt: string;
  model: string;
  effort: string;
  sourceIds: string[];
  referenceId: string | null;
  startedAt: string;
  completedAt?: string;
  preview: boolean;
  hasSubtitles?: boolean;
  status: "running" | "completed" | "failed" | "superseded";
  timeline?: {
    assetId: string;
    start: number;
    end?: number;
    offset: number;
    duration: number;
  }[];
  events: EditingEvent[];
};

export const samples: Asset[] = [
  "desert",
  "lake",
  "surf",
  "tokyo",
  "car",
  "pacific",
].map((id, i) => ({
  id,
  name:
    [
      "Red canyon",
      "Dolomites",
      "In the barrel",
      "Tokyo nights",
      "Track day",
      "Pacific",
    ][i] + ".mp4",
  duration: i + 6,
  sample: true,
}));
export const emptyDraft = (): Draft => ({
  options: {
    priority: "auto",
    platform: "auto",
    zoom: "auto",
    captions: "auto",
  },
  sources: [],
  prompt: "",
  model: "",
  effort: "Medium",
});
export const starters: Tab[] = [
  [
    "Alpine escape",
    1,
    0,
    "Make a cinematic travel edit with a warm grade and a fade.",
  ],
  ["Tokyo after dark", 3, 4, "Make a cool, fast-paced widescreen edit."],
  [
    "Pacific coast",
    5,
    2,
    "Cut a vertical reel with natural colors and a fade.",
  ],
].map(([name, a, b, prompt], i) => ({
  id: "sample" + i,
  name: String(name),
  initial: {
    ...emptyDraft(),
    sources: [samples[+a], samples[+b]],
    prompt: String(prompt),
  },
}));
export const media = (id: string, kind: string) =>
  api + "/media/" + id + "/" + kind;
export const poster = (asset: Asset) =>
  asset.sample ? "/samples/" + asset.id + ".jpg" : media(asset.id, "poster");
export const original = (asset: Asset) =>
  asset.sample ? "/samples/" + asset.id + ".mp4" : media(asset.id, "original");
export const clock = (s: number) =>
  Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");

export async function request<T>(
  path: string,
  body?: object,
  method = body ? "POST" : "GET",
): Promise<T> {
  const form = body instanceof FormData;
  const response = await fetch(api + path, {
    method,
    credentials: "include",
    cache: "no-store",
    headers: body && !form ? { "Content-Type": "application/json" } : {},
    body: form ? body : JSON.stringify(body),
  }).catch(() => {
    throw new Error(
      "Filmrail’s editing service is unavailable. Restart Filmrail.",
    );
  });
  if (response.status === 401)
    window.dispatchEvent(new Event("filmrail-expired"));
  const data = await response.json().catch(() => ({
    error:
      response.status === 404
        ? "Item unavailable in this account."
        : "Request failed.",
  }));
  if (!response.ok)
    throw new Error(data.error || "Request failed. Please try again.");
  return data;
}

export async function importAsset(file: File) {
  const data = new FormData();
  data.append("video", file);
  return request<Asset>("/assets", data);
}

export function latestActions(events: EditingEvent[]) {
  const actions = new Map<string, EditingEvent>();
  for (const event of events)
    if ((actions.get(event.id)?.sequence ?? 0) < event.sequence)
      actions.set(event.id, event);
  return [...actions.values()];
}

export function receiveUpdate(
  runs: Run[],
  message: { history?: Run[]; event?: EditingEvent; run?: Run },
) {
  if (message.history)
    return message.history.map((run) => ({
      ...run,
      events: latestActions(run.events),
    }));
  const { run, event } = message;
  if (run) {
    if (!runs.some((r) => r.id === run.id))
      return [...runs, { ...run, events: [] }];
    return runs.map((r) =>
      r.id === run.id ? { ...r, ...run, events: r.events } : r,
    );
  }
  return event
    ? runs.map((r) =>
        r.id === event.runId
          ? { ...r, events: latestActions([...r.events, event]) }
          : r,
      )
    : runs;
}
export function startedActions(run: Run) {
  return run.events
    .filter((e) => e.startedAt && e.status !== "pending")
    .sort((a, b) => Date.parse(a.startedAt!) - Date.parse(b.startedAt!));
}
export function editDefaults(run?: Run): EditOptions {
  const {
    gptModel,
    reasoningEffort,
    priority,
    platform,
    zoom,
    captions,
    brand,
    soundtrackId,
    referenceStyle,
  } = run?.options ?? emptyDraft().options;
  return {
    gptModel,
    reasoningEffort,
    priority,
    platform,
    zoom,
    captions,
    brand,
    soundtrackId,
    referenceStyle,
  };
}
export const durationOf = (run: Run) =>
  run.timeline?.reduce((sum, c) => sum + c.duration, 0) ?? 0;

export function templateBrief(version: Run, runs: Run[]) {
  const prompts: string[] = [];
  let current: Run | undefined = version;
  for (let i = runs.indexOf(version); i >= 0 && current; i--) {
    if (current !== runs[i]) continue;
    if (
      ![
        "Apply the selected edit style.",
        "Apply timeline edits",
        "Reset to automatic cuts",
      ].includes(current.prompt)
    )
      prompts.unshift(current.prompt);
    const parent: string | undefined = current.options?.parentId;
    current = parent
      ? runs.find((r) => r.id === parent)
      : runs
          .slice(0, i)
          .reverse()
          .find((r) => r.status === "completed");
  }
  return prompts.join("\n").slice(-2000) || "Apply the selected edit style.";
}
export function retryRequest(run: Run) {
  const { sourceIds, referenceId, model, effort, prompt, options } = run;
  return { sourceIds, referenceId, model, effort, prompt, options };
}
