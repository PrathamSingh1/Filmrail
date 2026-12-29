import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { mediaDir } from "../src/config/environment.js";
import { file, runTool } from "../src/lib/media.js";
import { captionCues, parseSubtitles } from "../src/service/captions.js";
import {
  alignSubtitles,
  formatSrt,
  readSourceWords,
} from "../src/service/subtitles.js";

test("source subtitles are extracted locally, retimed, and optional", async (t) => {
  await mkdir(mediaDir, { recursive: true });
  const dir = await mkdtemp(join(mediaDir, "subtitle-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const plain = relative(mediaDir, join(dir, randomUUID()));
  const embedded = relative(mediaDir, join(dir, randomUUID()));
  const signal = new AbortController().signal;
  const fixture = join(dir, "fixture.srt");
  await writeFile(fixture, "1\n00:00:00,500 --> 00:00:02,000\nOne two three\n");
  await runTool("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=s=32x32:d=2",
    "-c:v",
    "libx264",
    file(plain),
  ]);
  await runTool("ffmpeg", [
    "-v",
    "error",
    "-i",
    file(plain),
    "-i",
    fixture,
    "-map",
    "0:v",
    "-map",
    "1:s",
    "-c:v",
    "copy",
    "-c:s",
    "mov_text",
    file(embedded),
  ]);
  const clip = { assetId: plain, start: 0, offset: 0, duration: 2 };
  assert.deepEqual(await alignSubtitles([clip], 1, signal), {
    words: [],
    missing: 1,
    transcribed: 0,
  });
  const { words, missing } = await alignSubtitles(
    [clip, { assetId: embedded, start: 1, offset: 2, duration: 0.5 }],
    2,
    signal,
  );
  assert.equal(missing, 1);
  assert.match(await readFile(file(embedded, ".srt"), "utf8"), /One two three/);
  assert.deepEqual(
    words.map((w) => w.text),
    ["two", "three"],
  );
  const edited = formatSrt(captionCues(words, 2, 2.5));
  assert.equal(edited, "1\n00:00:02,000 --> 00:00:02,500\ntwo three\n");
  assert.deepEqual(parseSubtitles(edited), words);
  await writeFile(
    file(plain, ".vtt"),
    "WEBVTT\n\n00:00.000 --> 00:01.000\nSidecar\n",
  );
  assert.equal((await readSourceWords(plain, signal))[0].text, "Sidecar");
  const override = [{ text: "Manual", start: 0, end: 1 }];
  await writeFile(file(embedded, ".words.json"), JSON.stringify(override));
  assert.deepEqual(await readSourceWords(embedded, signal), override);
  await writeFile(file(plain, ".speech.json"), JSON.stringify(override));
  const audio = [{ id: plain, duration: 2 }];
  const preferred = await alignSubtitles([clip], 1, signal, audio);
  assert.equal(preferred.words[0].text, "Sidecar");
  await rm(file(plain, ".vtt"));
  const cached = await alignSubtitles([clip], 1, signal, audio);
  assert.deepEqual(cached.words, override);
  assert.equal(cached.transcribed, 1);
  await assert.rejects(alignSubtitles([clip], 1, AbortSignal.abort()), {
    name: "AbortError",
  });
});
