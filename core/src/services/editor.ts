import { applyStyle, editHistory, placeInserts } from "./revision.js";
import { access, writeFile } from "node:fs/promises";
import { db } from "../lib/db.js";
import { file } from "../lib/media.js";
import { performSteps, streams, updateRun } from "../repository/history.js";
import type { Asset, Run } from "../generated/prisma/client.js";
import { editOptions, type Instruction } from "../validation/input.js";
import { readSkills, resolveSkills } from "./skills.js";
import {
  cutawayTags,
  directEdit,
  previousDecision,
  saveDecision,
} from "./director.js";
import { previousCut, timelineDuration } from "./timing.js";
import { accountIssue, inspectAccount, type Provider } from "./accounts.js";
import { planEdits, type Plan } from "./planner.js";
import {
  buildTimeline,
  manualTimeline,
  renderVideo,
  transitionTimes,
  type Clip,
} from "./render.js";
import { cameraRequest, impactTimes } from "./motion.js";
import { frameSources, type Framing } from "./framing.js";
import { prepareGrades } from "./grading.js";
import { lookDistance, sampleLook } from "./reference.js";
import { inspectStyle, timeScenes, type Shots } from "./style.js";
import { zones, captionCues, captionTrack, type Word } from "./captions.js";
import { alignSubtitles, formatSrt } from "./subtitles.js";

async function edit(
  run: Run,
  account: { id: string; email: string },
  assets: Asset[],
  reference: Asset | undefined,
  signal: AbortSignal,
) {
  let hasCaptions = false;
  const audio = assets.filter((a) => a.hasAudio);
  let plan: Plan;
  let cutawayOrder: number[] = [];
  let tags: string[][] = [];
  let section: string | undefined;
  let appliedStyle: Instruction["options"]["stylePad"];

  let shots: Shots = [];
  let clips: Clip[];
  let savedCut: ReturnType<typeof previousCut>;
  const framing: Framing = new Map();
  const portraitSources = () =>
    assets.filter(
      (asset) =>
        asset.width / asset.height > plan.aspect &&
        (clips.some((c) => c.assetId === asset.id) ||
          plan.inserts.some((i) => i.id === asset.id)),
    );
  const options = editOptions.parse(run.options ?? {});
  const board = options.referenceStyle?.board;
  const styleReference =
    reference && board
      ? {
          ...reference,
          width: (reference.width * board.width) / board.count,
          height: reference.height * board.height,
        }
      : options.referenceStyle?.mode === "grade" && reference
        ? { ...reference, width: 0 }
        : reference;
  let words: Word[] = [];
  return performSteps(run, signal, [
    [
      "LOOK",
      "Checking source footage",
      async () => {
        for (const asset of assets) await access(file(asset.id));
        return assets
          .map(
            (a) =>
              a.name +
              " · " +
              a.width +
              "×" +
              a.height +
              " · " +
              a.duration.toFixed(1) +
              "s",
          )
          .join("\n");
      },
    ],
    [
      "LOOK",
      "Reading reference video",
      async (report) => {
        if (options.referenceStyle?.mode === "grade")
          return "Color only. Reference and source will be measured together after cutting.";
        shots = await inspectStyle(
          reference!,
          options.referenceStyle,
          signal,
          report,
        );
        return (
          shots.length +
          (board
            ? " storyboard panels at " + board.time.toFixed(2) + "s"
            : " reference scenes") +
          " · " +
          [...new Set(shots.map((s) => s.layout))].join(", ") +
          ". Using source footage and dialogue." +
          (shots[0]?.caption
            ? " Matched a recurring caption row at " +
              Math.round(shots[0].caption.line * 100) +
              "% of frame height across " +
              shots[0].caption.samples +
              " samples. Placement adapts to faces."
            : "")
        );
      },
      () => (reference ? undefined : "No reference attached."),
    ],
    [
      "PLAN",
      "Interpreting the edit",
      async () => {
        const rows = await db.run.findMany({
          where: {
            projectId: run.projectId,
            status: { not: "failed" },
          },
          orderBy: { startedAt: "asc" },
          select: {
            id: true,
            status: true,
            prompt: true,
            sourceIds: true,
            referenceId: true,
            options: true,
            timeline: true,
          },
        });
        const previous = editHistory(rows, run.id);
        const prompts = previous.map((p) => p.prompt);
        savedCut = previousCut(
          previous.filter((p) => p.status === "completed").reverse(),
          { ...run, options },
        );
        const intended = planEdits(prompts, "natural", styleReference);
        const platform =
          options.platform === "auto" ? intended.platform : options.platform;
        const rules = resolveSkills(
          await readSkills(account.id),
          platform,
          options.priority,
          run.prompt,
        );
        const directions = [...rules.lines, ...prompts];
        plan = planEdits(directions, "natural", styleReference);
        const priorPlan = planEdits(
          directions.slice(0, -1),
          "natural",
          styleReference,
        );
        const saved =
          savedCut && previousDecision(savedCut.prior.options, priorPlan);
        const priorOptions = savedCut?.prior.options as
          | {
              tags?: unknown;
              appliedStyle?: unknown;
              stylePad?: unknown;
              captionWords?: number;
            }
          | undefined;
        appliedStyle =
          options.stylePad ??
          editOptions.shape.stylePad.parse(
            priorOptions?.appliedStyle ?? priorOptions?.stylePad,
          );
        if (saved) {
          tags = cutawayTags.parse(priorOptions?.tags ?? []);
          if (
            (priorOptions?.captionWords === 1 ||
              priorOptions?.captionWords === 2) &&
            !/captions?|subtitles?|words?/i.test(run.prompt)
          )
            plan.captionWords = priorOptions.captionWords;
        }
        const previousCamera = { ...priorPlan, ...saved };
        const camera = cameraRequest(run.prompt, previousCamera);
        if (
          camera.zoomPercent !== undefined ||
          camera.cycleSeconds !== undefined
        )
          camera.zoom ??=
            previousCamera.zoom === "off" ? plan.zoom : previousCamera.zoom;
        const model = run.model as Provider;
        let planner = "Reused the saved plan";

        if (
          saved &&
          ((options.stylePad &&
            run.prompt === "Apply the selected edit style.") ||
            run.prompt === "Update the soundtrack." ||
            run.prompt === "Apply the reference style." ||
            run.prompt === "Remove the reference style.")
        ) {
          const { order, ...settings } = saved;
          Object.assign(plan, settings);
          cutawayOrder = order;
        } else {
          const issue = accountIssue(
            await inspectAccount(model),
            account.email,
          );
          if (issue) throw Error(issue);
          const result = await directEdit(
            model,
            plan,
            directions,
            assets.slice(1).map((a) => a.name),
            signal,
            saved,
            options.reasoningEffort,
            options.gptModel,
          );
          planner =
            model === "Codex"
              ? (options.gptModel ?? "Codex Auto") +
                " · " +
                (options.reasoningEffort ?? "auto") +
                " reasoning"
              : model;
          cutawayOrder = result.order;
          if (!saved) tags = result.tags;
        }
        if (savedCut) {
          plan.speed = savedCut.speed;
          plan.removeFillers = false;
        }
        if (options.ranges) plan.broll = false;
        if (options.stylePad)
          section = await applyStyle(plan, options.stylePad);
        else if (appliedStyle) plan.matchReference = false;
        if (options.brand) {
          plan.sfPro = options.brand.font === "SF Pro Display";
          plan.uppercase = options.brand.uppercase;
        }
        Object.assign(plan, camera);
        if (
          options.marks?.length &&
          /shutter|sweep|whoosh|transition sound/i.test(run.prompt) &&
          plan.effects.cue !== null
        ) {
          plan.effects.cue = {
            kind: /shutter/i.test(run.prompt) ? "shutter" : "sweep",
            time: options.marks[0].time,
          };
        }
        if (
          options.marks?.length &&
          /zoom|punch|focus|push in/i.test(run.prompt) &&
          camera.zoom !== "off"
        ) {
          plan.focus = options.marks;
          plan.zoom = "impact";
        } else if (
          savedCut &&
          saved &&
          plan.zoom === "impact" &&
          !camera.zoom
        ) {
          plan.focus = editOptions.shape.marks.parse(
            (savedCut.prior.options as { focus?: unknown })?.focus,
          );
        }
        if (
          !board &&
          shots.length &&
          !audio.length &&
          assets.length > 1 &&
          !plan.broll &&
          shots.length <= 100
        )
          plan.referenceCuts = timeScenes(
            shots,
            reference!.duration,
            Math.min(
              plan.limit,
              assets.reduce((total, a) => total + a.duration / plan.speed, 0),
            ),
            [],
          )
            .slice(1)
            .map((s) => s.start);
        if (shots.length) {
          if (
            shots[0]?.caption?.caps &&
            !options.brand &&
            !directions.some((text) =>
              /sentence case|lowercase|normal case|no all caps/i.test(text),
            )
          )
            plan.uppercase = true;
          const lastCaptionRequest = prompts.findLast((text) =>
            /captions?|subtitles?/i.test(text),
          );
          if (
            (!lastCaptionRequest && shots.some((s) => s.typography)) ||
            (lastCaptionRequest && intended.captions)
          )
            plan.captions = true;
          if (
            lastCaptionRequest &&
            /(?:no|remove|without|disable) (?:the )?(?:captions?|subtitles?)/i.test(
              lastCaptionRequest,
            )
          )
            plan.captions = false;
          plan.composition = {
            shots,
            cues: [],
            motion:
              options.zoom === "auto" &&
              plan.zoom === "off" &&
              !/no zoom|without zoom|disable zoom|remove (?:the )?zoom/i.test(
                prompts.join(" "),
              ),
            brand:
              options.brand ??
              (plan.sfPro
                ? {
                    font: "SF Pro Display",
                    color: "#ffffff",
                    uppercase: plan.uppercase,
                  }
                : undefined),
            zone: zones[
              options.platform === "auto" ? plan.platform : options.platform
            ],
          };
        }
        if (options.platform !== "auto") {
          plan.platform = options.platform;
          plan.aspect = options.platform === "original" ? 0 : 9 / 16;
        }
        if (options.zoom !== "auto") {
          plan.zoom = options.zoom;
          plan.effects.release = false;
        }
        if (options.captions !== "auto") {
          plan.captions = options.captions !== "off";
          plan.captionWords = options.captions === "one" ? 1 : 2;
        }
        return (
          (section
            ? section +
              " skill · " +
              plan.zoom +
              " zoom · " +
              plan.zoomPercent +
              "% · " +
              plan.cycleSeconds +
              "s cycle. "
            : "") +
          planner +
          " · " +
          plan.style +
          " look. Applied your instructions at " +
          plan.speed +
          "× speed with " +
          run.effort.toLowerCase() +
          " render effort. " +
          rules.summary +
          " · " +
          plan.platform +
          " layout."
        );
      },
    ],
    [
      "CUT",
      "Selecting clip ranges",
      async () => {
        if (savedCut) {
          clips = savedCut.clips;
          return (
            "Preserved " +
            clips.length +
            " saved ranges at " +
            plan.speed +
            "× (" +
            timelineDuration(clips).toFixed(2) +
            "s)."
          );
        }
        if (options.ranges) {
          clips = manualTimeline(options.ranges, plan.speed);
          return (
            clips.length +
            " source ranges from your timeline, retimed at " +
            plan.speed +
            "×."
          );
        }
        clips = await buildTimeline(
          plan.broll ? assets.slice(0, 1) : assets,
          plan,
          signal,
        );
        return (
          clips.length +
          " ranges · " +
          clips.reduce((n, c) => n + c.duration, 0).toFixed(1) +
          "s total" +
          (plan.removePauses
            ? ". Scanned audio for gaps below −36 dB where available."
            : ". Used source lengths within the duration limit.")
        );
      },
    ],
    [
      "LOOK",
      "Reading subtitles and transcribing dialogue",
      async (report) => {
        const result = await alignSubtitles(
          clips,
          plan.speed,
          signal,
          audio,
          report,
          plan.removeFillers && !options.ranges,
        );
        clips = result.clips;
        words = result.words;
        if (!words.length) {
          const effects = [
            plan.removeFillers && !options.ranges && "filler removal",
            plan.captions && "captions",
            plan.zoom === "impact" && !plan.focus && "word-triggered zoom",
          ].filter(Boolean);
          plan.captions = false;
          if (plan.zoom === "impact" && !plan.focus) plan.zoom = "off";
          return {
            skipped:
              "No timed speech in the selected ranges. Continuing without " +
              (effects.join(" or ") || "speech-based cutaway matching") +
              ". You can import SRT or VTT in Media and retry.",
          };
        }
        return (
          words.length +
          " word timings aligned to the cut. " +
          (result.transcribed
            ? "Used offline Whisper for " +
              result.transcribed +
              (result.transcribed === 1 ? " source." : " sources.")
            : "Used existing subtitles.") +
          (plan.removeFillers && !options.ranges
            ? " Removed " + result.removed + " timed fillers."
            : "") +
          (result.missing
            ? " Sources without timed speech: " + result.missing + "."
            : "")
        );
      },
      () =>
        plan.captions ||
        (plan.zoom === "impact" && !plan.focus) ||
        (plan.broll && !!audio.length) ||
        (plan.removeFillers && !options.ranges)
          ? undefined
          : "Word timing not required.",
    ],
    [
      "ADD",
      "Arranging footage",
      async () => {
        const length = timelineDuration(clips);
        if (
          plan.focus?.some(
            (m) => m.time >= length || (m.end ?? 0) > length + 0.05,
          )
        )
          throw Error("A focus mark is outside this cut. Adjust it and retry.");
        if (plan.effects.cue && plan.effects.cue.time >= length)
          throw Error(
            "The transition falls outside the " +
              length.toFixed(2) +
              "s timeline. Choose an earlier timestamp.",
          );
        await updateRun(run.id, {
          options: {
            ...options,
            referenceScenes: shots.length
              ? shots.map(({ layout, start, base, accent }) => ({
                  layout,
                  start,
                  base,
                  accent,
                }))
              : undefined,
            appliedStyle,
            section,
            tags,
            captionWords: plan.captionWords,
            focus: plan.focus,
            decision: saveDecision(plan, cutawayOrder),
          },
          timeline: clips.map((c) => ({
            ...c,
            end: c.start + c.duration * plan.speed,
          })),
        });
        if (options.ranges)
          return "Used your chosen clip order and trim points.";
        return (
          (plan.referenceCuts.length
            ? "Rotated silent clips at reference cuts. "
            : plan.reverse
              ? "Reversed clip order. "
              : "Kept attachment order. ") +
          clips.length +
          (clips.length === 1
            ? " segment on the timeline."
            : " segments on the timeline.")
        );
      },
    ],
    [
      "ADD",
      "Matching local B-roll",
      async () => {
        const last = clips.at(-1)!;
        const duration = last.offset + last.duration;
        const candidates = [
          ...new Set([
            ...cutawayOrder.map((i) => assets[i]),
            ...assets.slice(1),
          ]),
        ];
        // Keep footage and dialogue local. The CLI only expands the supplied filenames.
        const ranked = [];
        const target = await sampleLook(
          (reference && !board ? reference : assets[0]).id,
          signal,
          3,
        );
        for (const candidate of candidates) {
          const sample = await sampleLook(candidate.id, signal, 3);
          ranked.push({
            ...candidate,
            tags: tags[assets.indexOf(candidate) - 1],
            distance: lookDistance(sample, target),
          });
        }
        const inserts = placeInserts(
          ranked,
          words,
          duration,
          appliedStyle?.pace,
        );
        plan.inserts = inserts;
        return (
          "Kept the main soundtrack. Compared dialogue, filenames and sampled color. " +
          inserts
            .map(
              (i) =>
                i.name +
                " at " +
                i.start.toFixed(2) +
                "s (" +
                (i.matched ? "dialogue match" : "paced placement") +
                ")",
            )
            .join(", ")
        );
      },
      () =>
        !plan.broll
          ? "No cutaways requested."
          : assets.length < 2
            ? "Attach extra clips for B-roll."
            : undefined,
    ],
    [
      "LOOK",
      "Detecting scenes and framing faces",
      async (report) =>
        frameSources(portraitSources(), framing, signal, report),
      () =>
        plan.aspect > 0 && plan.aspect < 1 && portraitSources().length
          ? undefined
          : "No horizontal crop needed for a portrait edit.",
    ],
    [
      "AUDIO",
      "Preparing dialogue",
      async () =>
        options.soundtrackId && !plan.mute
          ? "Mixing the selected soundtrack below speech with automatic ducking."
          : plan.mute
            ? "Muted the output."
            : plan.clean
              ? "Enabled noise reduction, high-pass filtering and level balancing."
              : "Preserved source sound and synchronized it to the cut.",
      () =>
        options.soundtrackId ||
        audio.some((a) => clips.some((c) => c.assetId === a.id))
          ? undefined
          : "No audio track in your footage.",
    ],
    [
      "COLOR",
      "Balancing color and matching the grade",
      async (report) => {
        const target =
          !board &&
          (plan.matchReference || options.referenceStyle?.mode === "grade")
            ? reference
            : undefined;
        if (
          plan.bypassGrade ||
          (!target && !plan.correctColor && plan.style === "natural")
        )
          return "Preserved original colors.";
        return prepareGrades(plan, clips, target, signal, report);
      },
    ],
    [
      "MOTION",
      "Timing captions and camera motion",
      async () => {
        const notes = [];
        if (plan.composition) {
          const span = board ? shots.length : reference!.duration;
          plan.composition.shots = timeScenes(
            shots,
            span,
            timelineDuration(clips),
            plan.captions
              ? captionCues(words, plan.captionWords, timelineDuration(clips))
              : words,
          );
          notes.push(
            "Mapped " +
              plan.composition.shots.length +
              " layouts across the cut. " +
              plan.composition.shots
                .slice(0, 10)
                .map((s) => s.start.toFixed(2) + "s " + s.layout)
                .join(" · "),
          );
        }
        if (plan.title) notes.push("Opening title “" + plan.title + "”");
        if (plan.fade) notes.push("Fade in and out");
        if (plan.effects.cue?.kind === "shutter" && plan.effects.release)
          notes.push("Quick zoom out at " + plan.effects.cue.time + "s.");
        if (plan.effects.cue?.kind === "shutter" && plan.effects.flash)
          notes.push("Brief flash synchronized to the shutter.");
        const peak = (1 + plan.zoomPercent / 100).toFixed(2) + "×";
        if (plan.zoom === "cycle")
          notes.push(
            "Zoom in and out from 1.00× to " +
              peak +
              " every " +
              Math.min(plan.cycleSeconds, timelineDuration(clips)).toFixed(1) +
              "s.",
          );
        else if (
          plan.zoom === "in" ||
          (plan.zoom === "out" && !plan.effects.release)
        )
          notes.push(
            peak +
              " zoom " +
              plan.zoom +
              " with eased motion, preserving playback speed.",
          );
        if (plan.captions || plan.zoom === "impact") {
          if (plan.zoom === "impact") {
            plan.hits =
              plan.focus?.map((m) => m.time) ??
              impactTimes(words, plan.impactPhrase);
            notes.push(
              plan.hits.length
                ? peak +
                    " zoom peaks at " +
                    plan.hits.map((t) => t.toFixed(2) + "s").join(", ") +
                    (plan.focus
                      ? " at your marks."
                      : plan.impactPhrase
                        ? " on your quoted words."
                        : " on emphasized words and phrase endings.")
                : "No matching dialogue. Kept the framing steady.",
            );
          }
          if (!plan.captions) return notes.join("\n");
          const last = clips.at(-1)!;
          const cues = captionCues(
            plan.uppercase
              ? words.map((word) => ({
                  ...word,
                  text: word.text.toUpperCase(),
                }))
              : words,
            plan.captionWords,
            last.offset + last.duration,
          );
          if (cues.length) {
            await writeFile(file(run.id, ".srt"), formatSrt(cues), { signal });
            await writeFile(
              file(run.id, ".ass"),
              captionTrack(
                cues,
                plan.platform,
                plan.aspect || assets[0].width / assets[0].height,
                plan.sfPro,
                options.brand,
              ),
            );
            if (plan.composition) plan.composition.cues = cues;
            hasCaptions = true;
            notes.push(
              cues.length +
                " timed captions · " +
                plan.platform +
                " layout · " +
                (plan.captionWords === 1
                  ? "one word per cue"
                  : "up to two words per cue"),
            );
          } else notes.push("No subtitle cues overlap the cut.");
        }
        return notes.join("\n");
      },
      () =>
        plan.composition ||
        plan.title ||
        plan.fade ||
        plan.captions ||
        plan.zoom !== "off" ||
        (plan.effects.cue && (plan.effects.flash || plan.effects.release))
          ? undefined
          : "No text or motion to apply.",
    ],
    [
      "AUDIO",
      "Placing transition effects",
      async () =>
        (plan.effects.cue?.kind === "shutter"
          ? "Added one camera shutter at "
          : "Added quiet sweeps at ") +
        transitionTimes(plan, clips)
          .map((t) => t.toFixed(2) + "s")
          .join(", ") +
        ". Limited the mix to prevent clipping.",
      () =>
        !plan.sfx && !plan.effects.cue
          ? "No sound effects requested."
          : plan.mute
            ? "The output is muted."
            : !transitionTimes(plan, clips).length
              ? "No transitions to emphasize."
              : undefined,
    ],
    [
      "EXPORT",
      "Rendering a live preview",
      async (report) => {
        await renderVideo(
          run,
          assets,
          clips,
          plan,
          hasCaptions,
          true,
          signal,
          report,
          framing,
        );
        signal.throwIfAborted();
        await updateRun(run.id, { preview: true });
        return "Encoded the opening segment at 480px for a quick review.";
      },
    ],
    [
      "EXPORT",
      "Encoding and checking video",
      async (report) => {
        const video = await renderVideo(
          run,
          assets,
          clips,
          plan,
          hasCaptions,
          false,
          signal,
          report,
          framing,
        );
        return (
          "Verified MP4 · " +
          video.width +
          "×" +
          video.height +
          " · " +
          video.duration.toFixed(1) +
          "s. Decoded both streams." +
          (video.reuseVideo ? " Reused video." : "") +
          (video.reuseAudio ? " Reused audio." : "") +
          video.warning
        );
      },
    ],
  ]);
}

// Serialize handoffs so an interrupted render cannot publish over a revision.
const workers = new Map<
  string,
  { controller: AbortController; done: Promise<void> }
>();

export async function startEdit(
  projectId: string,
  request: Instruction,
  account: { id: string; email: string },
) {
  const ids = request.referenceId
    ? [...request.sourceIds, request.referenceId]
    : [...request.sourceIds];
  if (request.options.soundtrackId) ids.push(request.options.soundtrackId);
  if (
    request.options.parentId &&
    !(await db.run.findFirst({
      where: {
        projectId,
        id: request.options.parentId,
        status: "completed",
        project: { ownerId: account.id },
      },
      select: { id: true },
    }))
  )
    return null;
  const rows = await db.asset.findMany({
    where: { ownerId: account.id, id: { in: ids } },
  });
  if (!ids.every((id) => rows.some((a) => a.id === id))) return null;
  if (
    request.options.soundtrackId &&
    !rows.some((r) => r.id === request.options.soundtrackId && r.hasAudio)
  )
    return null;
  const assets = request.sourceIds.map((id) => rows.find((a) => a.id === id)!);
  if (
    request.options.ranges?.some(
      (range) =>
        !assets.some(
          (a) => a.id === range.assetId && range.end <= a.duration + 0.001,
        ),
    )
  )
    return null;
  const reference = rows.find((a) => a.id === request.referenceId);
  if (assets.some((a) => !a.width) || reference?.width === 0) return null;
  const last = workers.get(projectId);
  last?.controller.abort();
  const controller = new AbortController();
  const started = Promise.resolve(last?.done).then(async () => {
    const [, run] = await db.$transaction([
      db.project.update({
        where: { id: projectId, ownerId: account.id },
        data: { updatedAt: new Date() },
      }),
      db.run.create({ data: { projectId, ...request } }),
    ]);
    streams.emit(projectId, { run });
    return run;
  });
  const done = started
    .then((run) => edit(run, account, assets, reference, controller.signal))
    .catch(() => console.error("Worker stopped. Verify database connectivity."))
    .finally(() => {
      if (workers.get(projectId)?.controller === controller)
        workers.delete(projectId);
    });
  workers.set(projectId, { controller, done });
  return started;
}
