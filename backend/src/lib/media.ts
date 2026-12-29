import { spawn } from "node:child_process";
import { join } from "node:path";
import { mediaDir } from "../config/environment.js";

export const file = (id: string, suffix = ".mp4") =>
  join(mediaDir, id + suffix);

export function runTool(
  tool: "ffmpeg" | "ffprobe",
  args: string[],
  signal?: AbortSignal,
  onOutput?: (chunk: Buffer) => void,
) {
  return new Promise<{ output: Buffer; log: string }>((resolve, reject) => {
    const proc = spawn(tool, ["-hide_banner", ...args], {
      signal,
      cwd: mediaDir,
      windowsHide: true,
      timeout: 900_000,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const chunks: Buffer[] = [];
    let log = "";
    proc.stdout.on("data", onOutput ?? ((chunk) => chunks.push(chunk)));
    proc.stderr.on("data", (chunk) => {
      log = (log + chunk).slice(-100000);
    });
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) resolve({ output: Buffer.concat(chunks), log });
      else {
        if (!signal?.aborted) console.warn(tool, log.slice(-450));
        reject(
          new Error(
            "Could not process the video. Check the file and FFmpeg installation.",
          ),
        );
      }
    });
  });
}

export const input = (path: string) => [
  "-protocol_whitelist",
  "file,pipe",
  "-format_whitelist",
  "mov,matroska,webm,avi,mpegts,mp3,wav,flac,ogg",
  "-i",
  path,
];

type ExpectedRender = { duration: number; width: number; height: number };
export function probeAsset(path: string) {
  return probeVideo(path, undefined, undefined, true);
}
export async function probeVideo(
  path: string,
  expected?: ExpectedRender,
  signal?: AbortSignal,
  allowAudioOnly = false,
) {
  const { output } = await runTool(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_type,width,height,duration,nb_frames:stream_disposition=attached_pic:stream_side_data=rotation:format=duration",
      "-of",
      "json",
      ...input(path),
    ],
    signal,
  );
  const data = JSON.parse(output.toString());
  const video = data.streams.find(
    (s: { codec_type: string; disposition?: { attached_pic: number } }) =>
      s.codec_type === "video" && !s.disposition?.attached_pic,
  );
  const duration = Number(data.format.duration);
  if (
    allowAudioOnly &&
    !video &&
    duration >= 0.1 &&
    duration <= 3600 &&
    data.streams.some((s: { codec_type: string }) => s.codec_type === "audio")
  ) {
    return { width: 0, height: 0, hasAudio: true, duration };
  }
  if (expected) {
    const audio = data.streams.find(
      (s: { codec_type: string }) => s.codec_type === "audio",
    );
    const matches = (value: unknown) =>
      Math.abs(Number(value) - expected.duration) <= 2 / 24;
    if (
      video?.width !== expected.width ||
      video?.height !== expected.height ||
      !matches(duration) ||
      !matches(video.duration) ||
      !matches(audio?.duration) ||
      !matches(Number(video.nb_frames) / 24)
    ) {
      throw Error(
        "Render verification failed. Expected " +
          expected.duration.toFixed(2) +
          "s of video and audio at " +
          expected.width +
          "×" +
          expected.height +
          ". The previous version is unchanged.",
      );
    }
  }
  if (
    !video?.width ||
    !video.height ||
    !Number.isFinite(duration) ||
    duration < 0.1 ||
    duration > (expected ? 3600.1 : 3600)
  ) {
    throw new Error("Choose a video between 0.1 seconds and one hour.");
  }
  const rotated = video.side_data_list?.some(
    (data: { rotation?: number }) => Math.abs(data.rotation ?? 0) === 90,
  );
  return {
    width: Number(rotated ? video.height : video.width),
    height: Number(rotated ? video.width : video.height),
    duration,
    hasAudio: data.streams.some(
      (s: { codec_type: string }) => s.codec_type === "audio",
    ),
  };
}

export async function extractSpeech(
  path: string,
  duration: number,
  signal: AbortSignal,
) {
  const { log } = await runTool(
    "ffmpeg",
    [
      ...input(path),
      "-vn",
      "-af",
      "silencedetect=n=-36dB:d=0.5",
      "-f",
      "null",
      "-",
    ],
    signal,
  );
  const sections: [number, number][] = [];
  let cursor = 0;
  for (const match of log.matchAll(/silence_(start|end): ([\d.]+)/g)) {
    const at = Number(match[2]);
    if (match[1] === "start" && at > cursor + 0.15) sections.push([cursor, at]);
    if (match[1] === "end") cursor = at;
  }
  if (cursor < duration - 0.1) sections.push([cursor, duration]);
  return sections.length ? sections : [[0, duration] as [number, number]];
}
