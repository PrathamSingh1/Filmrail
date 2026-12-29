import assert from "node:assert/strict";
import test from "node:test";
import { mkdir } from "node:fs/promises";
import { mediaDir } from "../src/config/environment.js";
import { runTool } from "../src/lib/media.js";
import { frameFilter, type Framing } from "../src/services/framing.js";

const asset = { id: "source", width: 320, height: 180 };
const framing: Framing = new Map([
  [
    "source",
    [
      { start: 0, center: 0.75, span: 0.19 },
      { start: 4, center: 0.25, span: 0.18 },
    ],
  ],
]);

test("vertical crops switch sides on the original scene boundary after a seek", async () => {
  await mkdir(mediaDir, { recursive: true });
  const filter = frameFilter(asset, framing, 90, 160, 3, 2, 0);
  const { output } = await runTool("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=black:s=320x180:r=2:d=2,drawbox=x=160:w=160:h=180:color=white:t=fill",
    "-vf",
    filter + ",scale=1:1,format=gray",
    "-f",
    "rawvideo",
    "-",
  ]);
  assert.deepEqual(
    [...output].map((value) => value > 127),
    [true, true, false, false],
  );
  assert.doesNotMatch(frameFilter(asset, framing, 90, 160, 4, 1, 0), /gte/);
});

test("keep the full source for uncertain or widely separated faces", async () => {
  const frames: Framing = new Map([["source", []]]);
  const safe = frameFilter(asset, frames, 90, 160, 0, 2, 0);
  frames.set("source", [{ start: 0, center: 0.5, span: 0.8 }]);
  assert.equal(frameFilter(asset, frames, 90, 160, 0, 2, 0), safe);
  assert.match(safe, /overlay=/);
  await runTool("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=s=320x180:d=1",
    "-vf",
    safe,
    "-f",
    "null",
    "-",
  ]);
});
test("uncertain group shots do not force adjacent shots wide", async () => {
  const mixed: Framing = new Map([
    [
      "source",
      [
        { start: 0, center: 0.2, span: 0.15 },
        { start: 0.5, center: null, span: 0 },
      ],
    ],
  ]);
  const filter = frameFilter(asset, mixed, 90, 160, 0, 1, 1);
  assert.match(filter, /between/);
  await runTool("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=s=320x180:d=1",
    "-vf",
    filter,
    "-f",
    "null",
    "-",
  ]);
});
