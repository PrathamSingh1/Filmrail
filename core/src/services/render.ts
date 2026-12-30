import { createHash } from "node:crypto";
import { colorCube, prepareGrades } from "./grading.js";
import { composite } from "./style.js";
import { readFile, access, rm } from "node:fs/promises";
import { editOptions } from "../validation/input.js";
import { writeFile } from "node:fs/promises";
import type { Asset, Run } from "../generated/prisma/client.js";
import {
  extractSpeech,
  file,
  input,
  probeVideo,
  runTool,
} from "../lib/media.js";
import { timelineDuration } from "./timing.js";
import type { Plan } from "./planner.js";
import { cameraFilter } from "./motion.js";
import { shutterFilter } from "./effects.js";
import { frameFilter, type Framing } from "./framing.js";
import type { Instruction } from "../validation/input.js";

export type Clip = {
  assetId: string;
  start: number;
  duration: number;
  offset: number;
};

export function manualTimeline(
  ranges: NonNullable<Instruction["options"]["ranges"]>,
  speed: number,
) {
  let offset = 0;
  return ranges.map(({ assetId, start, end }) => {
    const duration = (end - start) / speed;
    const clip = { assetId, start, duration, offset };
    offset += duration;
    return clip;
  });
}

export async function buildTimeline(
  assets: Asset[],
  plan: Plan,
  signal: AbortSignal,
) {
  const clips: Clip[] = [];
  let offset = 0;
  const ordered = plan.reverse ? [...assets].reverse() : assets;
  if (plan.referenceCuts.length) {
    const shots = ordered.map((asset) => ({ asset, start: 0 }));
    while (shots.length && offset < plan.limit) {
      if (clips.length >= 120)
        throw Error("More than 120 reference cuts. Use a shorter reference.");
      const shot = shots.shift()!;
      const end =
        plan.referenceCuts.find((time) => time > offset + 0.05) ?? plan.limit;
      const duration = Math.min(
        (shot.asset.duration - shot.start) / plan.speed,
        plan.limit - offset,
        end - offset,
      );
      if (duration < 0.05) continue;
      clips.push({
        assetId: shot.asset.id,
        start: shot.start,
        duration,
        offset,
      });
      offset += duration;
      shot.start += duration * plan.speed;
      if (shot.asset.duration - shot.start > 0.05) shots.push(shot);
    }
    if (clips.length) return clips;
  }
  for (const asset of ordered) {
    const spans =
      plan.removePauses && asset.hasAudio
        ? await extractSpeech(file(asset.id), asset.duration, signal)
        : [[0, asset.duration]];
    for (const [start, end] of spans) {
      const duration = Math.min(
        (end - start) / plan.speed,
        plan.limit - offset,
      );
      if (duration < 0.05) continue;
      if (clips.length >= 120)
        throw new Error("More than 120 cuts. Try a shorter source.");
      clips.push({ assetId: asset.id, start, duration, offset });
      offset += duration;
      if (offset >= plan.limit) return clips;
    }
  }
  if (!clips.length)
    throw new Error("No usable video remained. Try a longer clip.");
  return clips;
}

export function transitionTimes(plan: Plan, clips: Clip[]) {
  if (plan.mute) return [];
  if (plan.effects.cue !== undefined)
    return plan.effects.cue ? [plan.effects.cue.time] : [];
  if (!plan.sfx) return [];
  const times = [
    ...plan.inserts.map((insert) => insert.start),
    ...plan.hits,
    ...clips.slice(1).map((c) => c.offset),
  ].sort((a, b) => a - b);
  const accents: number[] = [];
  for (const time of times) {
    if (time >= (accents.at(-1) ?? -2) + 1.5) accents.push(time);
    if (accents.length >= 24) break;
  }
  return accents;
}

export async function renderVideo(
  run: Run,
  assets: Asset[],
  clips: Clip[],
  plan: Plan,
  hasCaptions: boolean,
  preview: boolean,
  signal: AbortSignal,
  report: (percent: number) => void,
  framing: Framing,
) {
  const size = preview
    ? 480
    : ({ Low: 854, Medium: 1280, High: 1920 }[run.effort] ?? 1280);
  const ratio = plan.aspect || assets[0].width / assets[0].height;
  const width = Math.max(2, Math.round((size * Math.min(1, ratio)) / 2) * 2);
  const height = Math.max(2, Math.round(size / Math.max(1, ratio) / 2) * 2);
  // Direct renders (including style previews) can skip the editor's COLOR step.
  if (!plan.bypassGrade && plan.style !== "natural" && !plan.grades.size)
    await prepareGrades(plan, clips, undefined, signal, () => {});
  const cubes = new Map(
    [...plan.grades.keys()].map((id, index) => [
      id,
      run.id + "-grade-" + index + ".cube",
    ]),
  );
  function gradeFilter(id: string) {
    const cube = cubes.get(id);
    return cube
      ? "scale=in_color_matrix=bt709:out_range=full,format=gbrp,lut3d=file=" +
          cube +
          ":interp=tetrahedral,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p"
      : "null";
  }
  const args: string[] = [];
  const pictureFilters: string[] = [];
  const soundFilters: string[] = [];
  const options = editOptions.parse(run.options ?? {});
  const inputs: string[] = [];
  const total = timelineDuration(clips);
  const length = preview ? Math.min(total, 8) : total;
  for (const [i, clip] of clips.entries()) {
    if (clip.offset >= length) break;
    const duration = Math.min(clip.duration, length - clip.offset);
    // Round the boundaries on a shared clock. Independent rounding of each
    // segment accumulates drift between image, dialogue and subtitles.
    const frames =
      Math.round((clip.offset + duration) * 24) - Math.round(clip.offset * 24);
    if (!frames) {
      if (preview && clip.offset + clip.duration > length) break;
      throw Error(
        "A selected range is shorter than one output frame. Increase its length.",
      );
    }
    const asset = assets.find((a) => a.id === clip.assetId)!;
    args.push(
      "-threads",
      "2",
      "-ss",
      String(clip.start),
      "-t",
      String(duration * plan.speed),
      ...input(file(asset.id)),
    );
    const video = [
      frameFilter(
        asset,
        framing,
        width,
        height,
        clip.start,
        duration * plan.speed,
        i,
      ),
      "setsar=1",
      "format=yuv420p",
      gradeFilter(asset.id),
    ];
    video.push(
      "setpts=(PTS-STARTPTS)/" + plan.speed,
      "fps=24",
      "tpad=stop_mode=clone:stop=1",
      "trim=end_frame=" + frames,
    );
    pictureFilters.push("[" + i + ":v]" + video.join(",") + "[v" + i + "]");
    const sound =
      asset.hasAudio && !plan.mute
        ? "[" +
          i +
          ":a]aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS,atempo=" +
          plan.speed +
          (plan.clean ? ",highpass=f=80,afftdn,dynaudnorm" : "") +
          ",apad"
        : "anullsrc=r=48000:cl=stereo";
    soundFilters.push(
      sound + ",atrim=end_sample=" + frames * 2000 + "[a" + i + "]",
    );
    inputs.push("[v" + i + "][a" + i + "]");
  }
  const sourceArgs = [...args];
  pictureFilters.push(
    inputs.map((_, i) => "[v" + i + "]").join("") +
      "concat=n=" +
      inputs.length +
      ":v=1:a=0[cut]",
  );
  soundFilters.push(
    inputs.map((_, i) => "[a" + i + "]").join("") +
      "concat=n=" +
      inputs.length +
      ":v=0:a=1[audio]",
  );
  let picture = "[cut]";
  for (const [index, insert] of plan.inserts.entries()) {
    if (insert.start >= length) break;
    args.push("-t", String(insert.duration), ...input(file(insert.id)));
    const label = "insert" + index;
    const source = assets.find((a) => a.id === insert.id)!;
    const inputIndex = inputs.length + index;
    pictureFilters.push(
      "[" +
        inputIndex +
        ":v]" +
        frameFilter(
          source,
          framing,
          width,
          height,
          0,
          insert.duration,
          inputIndex,
        ) +
        ",setsar=1,fps=24," +
        gradeFilter(source.id) +
        ",setpts=PTS-STARTPTS+" +
        insert.start +
        "/TB[" +
        label +
        "]",
    );
    const next = "[layer" + index + "]";
    pictureFilters.push(
      picture +
        "[" +
        label +
        "]overlay=eof_action=pass:repeatlast=0:enable='between(t," +
        insert.start +
        "," +
        (insert.start + insert.duration) +
        ")'" +
        next,
    );
    picture = next;
  }
  const last = clips.at(-1)!;
  const effects = [
    cameraFilter(
      plan.zoom,
      last.offset + last.duration,
      plan.hits,
      plan.effects,
      plan.zoomPercent,
      plan.cycleSeconds,
      plan.focus,
    ),
  ];
  const finish: string[] = [];
  const overlays = plan.composition ? finish : effects;
  const cue = plan.effects.cue;
  if (cue?.kind === "shutter" && plan.effects.flash) {
    overlays.push(
      "eq=brightness='0.45*max(0,1-(t-" +
        cue.time +
        ")/0.14)':eval=frame:enable='between(t," +
        cue.time +
        "," +
        (cue.time + 0.14) +
        ")'",
    );
  }
  if (hasCaptions && !plan.composition) overlays.push("ass=" + run.id + ".ass");
  if (plan.title) {
    await writeFile(file(run.id, ".txt"), plan.title);
    overlays.push(
      "drawtext=textfile=" +
        run.id +
        ".txt:expansion=none:fontsize=w/18:fontcolor=white:shadowx=2:shadowy=2:x=(w-tw)/2:y=(h-th)/2:alpha='min(1,t*4)*min(1,max(0,(3-t)*3))'",
    );
  }
  if (plan.fade)
    overlays.push(
      "fade=in:d=0.35",
      "fade=out:st=" + Math.max(0, length - 0.35) + ":d=0.35",
    );
  pictureFilters.push(picture + effects.join(",") + "[video]");
  const soundtrack = plan.mute ? undefined : options.soundtrackId;
  const videoInputs = args.filter((arg) => arg === "-i").length;
  if (soundtrack) {
    args.push("-stream_loop", "-1", ...input(file(soundtrack)));
    soundFilters.push(
      "[audio]asplit=2[dialogue][key]",
      "[" +
        videoInputs +
        ":a]aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS,atrim=duration=" +
        length +
        ",volume=0.23[bed]",
      "[bed][key]sidechaincompress=threshold=0.025:ratio=8:attack=12:release=380[ducked]",
      "[dialogue][ducked]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95:level=0:latency=1[scored]",
    );
  }
  const track = soundtrack ? "[scored]" : "[audio]";
  const accents = transitionTimes(plan, clips).filter((t) => t < length);
  for (const [i, time] of accents.entries()) {
    if (cue?.kind === "shutter") {
      soundFilters.push(shutterFilter(time) + "[swish" + i + "]");
      continue;
    }
    const delay = Math.max(0, Math.round((time - 0.09) * 1000));
    soundFilters.push(
      "anoisesrc=color=pink:duration=0.32:amplitude=0.38:sample_rate=48000:seed=" +
        (i + 1) +
        ",highpass=f=260,lowpass=f=3400,afade=t=in:d=0.09,afade=t=out:st=0.09:d=0.23,adelay=" +
        delay +
        ":all=1[swish" +
        i +
        "]",
    );
  }
  if (accents.length) {
    soundFilters.push(
      track +
        accents.map((_, i) => "[swish" + i + "]").join("") +
        "amix=inputs=" +
        (accents.length + 1) +
        ":duration=first:normalize=0,alimiter=limit=0.98:level=0:latency=1[mix]",
    );
  }
  const path = file(run.id, preview ? ".draft.mp4" : ".mp4");
  // Only reuse streams from a validated parent. Include generated ASS text, not just its path.
  const digest = (value: unknown) =>
    createHash("sha256").update(JSON.stringify(value)).digest("hex");
  const suffix = preview ? ".draft.mp4" : ".mp4";
  const keys = {
    picture: digest([
      run.projectId,
      run.effort,
      preview,
      args.slice(0, soundtrack ? -input("").length - 2 : undefined),
      pictureFilters.join(";").replaceAll(run.id, "<run>"),
      plan.title,
      [...plan.grades],
      plan.composition,
      plan.composition?.shots.some((s) => s.layout === "silhouette")
        ? [soundFilters, soundtrack]
        : undefined,
      finish.join(",").replaceAll(run.id, "<run>"),
      hasCaptions ? await readFile(file(run.id, ".ass"), "utf8") : null,
    ]),
    audio: digest([run.projectId, sourceArgs, soundFilters, soundtrack]),
  };
  const parent = options.parentId;
  let reuseVideo = false,
    reuseAudio = false;
  if (parent) {
    try {
      await access(file(parent, suffix));
      const prior = JSON.parse(
        await readFile(file(parent, suffix + ".json"), "utf8"),
      );
      reuseVideo = prior.picture === keys.picture;
      reuseAudio = prior.audio === keys.audio;
    } catch {
      /* Versions before stream caching require a full encode. */
    }
  }
  const filters = [
    ...(reuseVideo ? [] : pictureFilters),
    ...(reuseAudio ? [] : soundFilters),
  ];
  const parentInput = args.filter((arg) => arg === "-i").length;
  if (parent && (reuseAudio || reuseVideo))
    args.push(...input(file(parent, suffix)));
  const styled = !!plan.composition && !reuseVideo;
  const base = path + ".base.mp4",
    layers = path + ".layers.mp4";
  const crf = run.effort === "High" ? "18" : "22";
  try {
    if (!reuseVideo)
      for (const [id, cube] of cubes)
        await writeFile(file(cube, ""), colorCube(plan.grades.get(id)!), {
          signal,
        });
    let pending = "";
    await runTool(
      "ffmpeg",
      [
        "-y",
        "-v",
        "error",
        "-progress",
        "pipe:1",
        "-stats_period",
        "0.5",
        ...args,
        ...(filters.length ? ["-filter_complex", filters.join(";")] : []),
        "-map",
        reuseVideo ? parentInput + ":v:0" : "[video]",
        "-map",
        reuseAudio ? parentInput + ":a:0" : accents.length ? "[mix]" : track,
        "-c:v",
        ...(reuseVideo
          ? ["copy"]
          : [
              "libx264",
              "-preset",
              preview ? "ultrafast" : "veryfast",
              "-threads",
              "4",
              "-crf",
              styled ? "14" : crf,
            ]),
        ...(reuseVideo ? [] : ["-colorspace", "bt709", "-color_range", "tv"]),
        "-c:a",
        reuseAudio ? "copy" : "aac",
        "-movflags",
        "+faststart",
        styled ? base : path,
      ],
      signal,
      (chunk) => {
        const lines = (pending + chunk.toString()).split("\n");
        pending = lines.pop()!;
        for (const line of lines) {
          if (!line.startsWith("out_time_us=")) continue;
          const microseconds = Number(line.slice(12));
          if (Number.isFinite(microseconds))
            report(
              Math.min(
                styled ? 25 : 99,
                Math.floor(microseconds / (length * (styled ? 40000 : 10000))),
              ),
            );
        }
      },
    );
    if (styled && plan.composition) {
      await composite(
        plan.composition,
        base,
        layers,
        total,
        finish.length ? "14" : crf,
        signal,
        (p) => report(25 + Math.floor(p * 0.69)),
      );
      await runTool(
        "ffmpeg",
        [
          "-y",
          "-v",
          "error",
          ...input(layers),
          ...input(base),
          "-map",
          "0:v:0",
          "-map",
          "1:a:0",
          ...(finish.length
            ? [
                "-vf",
                finish.join(","),
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                crf,
              ]
            : ["-c:v", "copy"]),
          "-c:a",
          "copy",
          "-movflags",
          "+faststart",
          path,
        ],
        signal,
      );
      report(96);
    }
  } finally {
    for (const cube of cubes.values())
      await rm(file(cube, ""), { force: true });
    if (styled)
      await Promise.all(
        [base, layers].map((p) => rm(p, { force: true, maxRetries: 3 })),
      );
  }
  const video = await probeVideo(
    path,
    { width, height, duration: length },
    signal,
  );
  let warning = "";
  if (!preview) {
    const { log } = await runTool(
      "ffmpeg",
      [
        "-v",
        "info",
        "-xerror",
        ...input(path),
        "-af",
        "volumedetect",
        "-f",
        "null",
        "-",
      ],
      signal,
    );
    const peak = Number(log.match(/max_volume: ([-.\d]+)/)?.[1]);
    if (peak < -75 && !plan.mute)
      warning = " The final mix is silent or very quiet.";
  }
  if (run.projectId)
    await writeFile(path + ".json", JSON.stringify(keys), { signal });
  return { ...video, warning, reuseAudio, reuseVideo };
}
