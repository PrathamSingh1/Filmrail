import { pipeline } from "@huggingface/transformers";
import { writeFile } from "node:fs/promises";
import { file, input, runTool } from "../lib/media.js";

const loadWhisper = () =>
  pipeline("automatic-speech-recognition", "Xenova/whisper-tiny.en", {
    dtype: "q8",
  });
let whisper: ReturnType<typeof loadWhisper> | undefined;

function timecode(seconds: number) {
  return new Date(seconds * 1000).toISOString().slice(11, 23).replace(".", ",");
}

export async function transcribe(
  id: string,
  duration: number,
  signal: AbortSignal,
) {
  const { output } = await runTool(
    "ffmpeg",
    [...input(file(id)), "-vn", "-ar", "16000", "-ac", "1", "-f", "f32le", "-"],
    signal,
  );
  whisper ??= loadWhisper();
  const recognize = await whisper.catch((error) => {
    whisper = undefined;
    throw error;
  });
  const result = await recognize(
    new Float32Array(output.buffer, output.byteOffset, output.length / 4),
    {
      chunk_length_s: 28,
      stride_length_s: 4,
      return_timestamps: true,
    },
  );
  const chunks = (Array.isArray(result) ? result[0] : result).chunks ?? [];
  signal.throwIfAborted();
  if (chunks.length)
    await writeFile(
      file(id, ".srt"),
      chunks
        .map(({ text, timestamp }, i) =>
          [
            i + 1,
            timecode(timestamp[0] || 0) +
              " --> " +
              timecode(timestamp[1] ?? duration),
            text.trim(),
            "",
          ].join("\n"),
        )
        .join("\n"),
    );
  return chunks.length;
}
