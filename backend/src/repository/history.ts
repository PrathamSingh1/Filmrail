import { EventEmitter } from "node:events";
import { existsSync } from "node:fs";
import { file } from "../lib/media.js";
import { db } from "../lib/db.js";
import type { Run, EditingEvent } from "../generated/prisma/client.js";

export const streams = new EventEmitter();

function withExports<T extends Run>(run: T) {
  return {
    ...run,
    hasSubtitles:
      run.status === "completed" && existsSync(file(run.id, ".srt")),
  };
}

export async function readHistory(projectId: string) {
  const runs = await db.run.findMany({
    where: { projectId },
    orderBy: { startedAt: "asc" },
    include: { events: { orderBy: { sequence: "asc" } } },
  });
  return runs.map(withExports);
}

export async function updateRun(
  id: string,
  data: Partial<Pick<Run, "preview" | "status" | "completedAt">> & {
    timeline?: object[];
    options?: object;
  },
) {
  const run = await db.run.update({ where: { id }, data });
  streams.emit(run.projectId, { run: withExports(run) });
}

type Step = [
  EditingEvent["category"],
  string,
  (report: (percent: number) => void) => Promise<string | { skipped: string }>,
  (() => string | undefined)?,
];

export async function performSteps(
  run: Run,
  signal: AbortSignal,
  steps: Step[],
) {
  let sequence = 0;
  const actions: EditingEvent[] = steps.map(([category, title], i) => ({
    category,
    title,
    id: run.id + "-" + i,
    runId: run.id,
    projectId: run.projectId,
    sequence: ++sequence,
    status: "pending",
    progress: null,
    startedAt: null,
    completedAt: null,
    recordedAt: new Date(),
    description: null,
  }));
  async function save(events: EditingEvent[]) {
    if (!events.length) return;
    await db.editingEvent.createMany({ data: events });
    for (const event of events) streams.emit(run.projectId, { event });
  }
  function change(
    event: EditingEvent,
    status: EditingEvent["status"],
    description: string | null = null,
  ) {
    const now = new Date();
    Object.assign(event, {
      status,
      description,
      recordedAt: now,
      sequence: ++sequence,
      startedAt: status === "running" ? now : event.startedAt,
      completedAt: status === "running" ? null : now,
      progress: status === "completed" ? 100 : null,
    });
    return event;
  }
  try {
    await save(actions);
    for (const [i, step] of steps.entries()) {
      signal.throwIfAborted();
      const skip = step[3]?.();
      const action = actions[i];
      if (skip) {
        await save([change(action, "skipped", skip)]);
        continue;
      }
      await save([change(action, "running")]);
      signal.throwIfAborted();
      // Keep database writes in order without blocking the encoder's stdout.
      let writing: Promise<void> | undefined;
      let writeError: unknown;
      const report = (percent: number) => {
        if (writing || signal.aborted || percent <= (action.progress ?? 0))
          return;
        action.progress = percent;
        const snapshot = {
          ...action,
          recordedAt: new Date(),
          sequence: ++sequence,
        };
        writing = save([snapshot])
          .catch((error) => {
            writeError = error;
          })
          .finally(() => {
            writing = undefined;
          });
      };
      const details = await step[2](report).finally(() => writing);
      if (writeError) throw writeError;
      signal.throwIfAborted();
      await save([
        typeof details === "string"
          ? change(action, "completed", details)
          : change(action, "skipped", details.skipped),
      ]);
    }
    await updateRun(run.id, { status: "completed", completedAt: new Date() });
  } catch (error) {
    const message =
      error instanceof Error && !error.message.includes("prisma")
        ? error.message.slice(0, 200)
        : "Processing failed";
    const remaining = actions.filter(
      (a) => a.status === "pending" || a.status === "running",
    );
    await save(
      remaining.map((a) =>
        signal.aborted
          ? change(a, "skipped", "Replaced by your next instruction.")
          : a.status === "running"
            ? change(a, "failed", message)
            : change(a, "skipped", "An earlier action failed."),
      ),
    );
    await updateRun(run.id, {
      status: signal.aborted ? "superseded" : "failed",
      completedAt: new Date(),
    });
  }
}
