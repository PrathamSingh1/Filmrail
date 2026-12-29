# Filmrail

Filmrail opens a video editing workspace through a signed-in Codex or Claude Code installation on your computer. The Next.js frontend and Express API have independent npm projects. There is no root workspace or Turborepo.

## Run locally

Use Node 24, PostgreSQL and an FFmpeg build with ffprobe, libx264, drawtext and subtitles on PATH. Run one API instance per database. Both services bind to loopback.

Put your Neon PostgreSQL connection string in `backend/.env` as `DATABASE_URL`. Prisma 7 uses the dedicated `filmrail` schema. The runtime keeps the supplied pooled endpoint. The migration config derives Neon’s direct endpoint for DDL.

In the first terminal, run

```sh
cd backend
npm ci
npm run setup:analysis
npm run generate
npm run migrate
npm run dev
```

In the second terminal, run

```sh
cd frontend
npm ci
npm run dev
```

Open [Filmrail](http://127.0.0.1:3000) or [port 3001](http://127.0.0.1:3001) if Next selected its fallback port. The API listens on port 4000. Use `npm test` and `npm run build` in each directory to check the code. Use `npm start` after building to serve the compiled version.

## Use an existing account

Run the API as the same desktop user who runs the CLI. Install a current [Codex CLI](https://developers.openai.com/codex/cli) or [Claude Code](https://code.claude.com/docs/en/setup). Sign in using the official tool in a terminal with `codex login` or `claude auth login`. Select **Check again** in Filmrail and choose your signed-in account. You can skip the terminal step if already signed in.

On Windows, when the VS Code OpenAI extension and the global npm Codex binary are both on PATH, Filmrail prefers the extension over the npm copy for both sign-in and planning. This keeps the editor and planner on the same model catalog. If running from a separate terminal, keep the standalone CLI up to date.

- Filmrail checks [Codex account/read](https://developers.openai.com/codex/app-server) and [Claude Code auth status](https://code.claude.com/docs/en/cli-reference). It requires a native account with an email and rejects API-key sessions. It never reads CLI credential files. Each tool handles its own sign-in and usage limits.
- If both tools report the same email, both are available in the composer. Different emails have separate projects, media, settings and skill files. Use the account button at the bottom of the sidebar to change defaults or disconnect. This ends the Filmrail session only. To sign out of a CLI, use that tool directly.
- This is a **trusted, single-user desktop** design. Anyone with access to the running local service can use the signed-in desktop accounts. Never expose the API through a tunnel, shared computer or public host. A local session expires after 12 hours or when the API restarts.
- To assign pre-account projects and clips, run `npm run link-workspace -- Codex` or `npm run link-workspace -- Claude` once from `backend` with the intended account signed in. This links all unassigned records and copies existing skill files without overwriting newer ones.

## Try an edit

1. Pick a starter project, select media thumbnails or drop clips into the composer. A reference video sets the aspect ratio and a duration limit.
2. Try “Make a 12 second vertical edit with a warm grade and a fade. Add title \"Arrival\".” Low, Medium and High set the longest output edge to 854, 1280 or 1920 pixels.
3. Expand an action to see its result. The player switches from the original to a short draft and then to the finished MP4. Open Timeline to seek to a segment.

4. While work is in progress, send another instruction to redirect the edit. The worker stops the previous render and carries the instructions forward. Expand the activity card to see the steps that have started. The pixel display follows worker events and encoder progress. It does not predict a finish time.

### Reviewing a version

- Pick a finished version above the player or from **History**. The next edit branches from that version. Filmrail keeps the other cuts and their exports.
- Open **Edit style** below the composer on Home, or drag the dot below a finished result. Moving right increases the frequency of camera cycles and cutaways. Moving up increases zoom strength and can add fades or transition accents. Speech speed and cut length stay fixed on style-only reviews. **Make v…** includes any text in the composer. Use arrow keys for small adjustments.
- Use **A** to play or draw a box, **P** for a point, **R** for a rectangle and **T** to select a range on the filmstrip. Ctrl-drag or Command-drag also selects a range. **Note** captures the current time. Remove a mark by clicking its chip. Marks use the selected export’s time and frame coordinates. Ask for “Zoom on these marks” or “Camera shutter here” to target the first mark with the shutter. These controls support timed camera moves and transition cues. They do not track an object through the shot.
- Choose **Save as a template** to reuse the branch’s instructions and style with different footage. **Brand kit** sets the caption font, color and capitalization. Both are saved to the current account’s browser storage.
- Import a local audio file or select audio from a video using **Soundtrack** beside the media scope. The mix loops the bed and ducks it under the dialogue. Removing the soundtrack chip clears it for the next version.
- **Post** opens a local handoff. Save the video and copy your post, or use the system share sheet if available. Filmrail does not sign in to social platforms or schedule posts.

### Timing and revisions

- “Camera shutter at 0 seconds” schedules one mechanical click at the opening. Add “flash and zoom out” for the opening picture effect. “Subtle zoom in and out” adds a gentle repeating camera move. Explicit shutter placement suppresses automatic sweeps at later cuts.
- Ask for “Zoom in and out by 20% every 6 seconds” or set Camera to **Zoom in and out**. A review like “make the zoom more intense” changes the saved motion. Subtle, dynamic and intense use 6%, 17% and 24% enlargement respectively. Explicit zoom amounts are limited to 2–35% and periods to 2–30 seconds. **From prompt** lets the chat switch camera modes.
- For an output length, say “trim the video to 30 seconds”. An effect timestamp leaves the edit length intact. A follow-up about camera motion, sound or color reuses the last compatible saved cuts. Changes to footage, trim points, silence removal or playback speed can change the timeline.
- Filmrail checks the draft against the opening eight seconds (or the shorter edit) and the export against the complete timeline, including video frame count, dimensions and both stream durations. Filmrail also decodes both final streams and flags very quiet audio. An invalid render is withheld and previous exports remain available. For compatible revisions, the renderer copies an unchanged encoded stream from the parent MP4. Changes within a stream require re-encoding that stream.

## Editing controls

- Choose **Edit** beside the effort selector. Pick Instagram Reels or YouTube Shorts for a vertical 9∶16 crop. Choose one word or up to two per caption. Both profiles reserve space below the text. Shorts shifts captions left of the action rail. Reels centers them a little higher. These are conservative presets informed by [Reels guidance](https://quelta.ai/tools/safe-zones/instagram-reels/) and [YouTube vertical video guidance](https://support.google.com/google-ads/answer/13547298). Actual overlays vary by app and device.
- For captions and word-triggered zoom, Filmrail checks imported timings first, then matching `backend/media/<asset-id>.srt` or `.vtt` files, then embedded text subtitles. FFmpeg prefers a non-forced default track and saves the extracted SRT locally. Word times are estimated evenly within each cue. Image-only subtitles and text burned into the picture are unsupported.
- For footage without usable subtitles, Filmrail transcribes the local audio with Whisper Small when word timing is needed. To override it, use the subtitles button beside **Media**, select the matching source and import SRT or WebVTT under 120 KB. On captioned exports, **SRT** downloads the captions aligned to the finished cut.
- Try “Slow zoom out”, “Zoom on impact lines” or “Zoom on \"the secret\"”. Impact mode uses the transcript, punctuation, pauses and emphasis words. Quoted phrases need a matching transcript. Unmatched phrases leave the camera still. The captions remain stationary.
- Attach your main clip first and give the remaining clips descriptive filenames. Ask for “B-roll and sound effects”. The planner suggests related words from filenames. Local matching compares these words with timed dialogue and compares sampled color with the reference or main clip. If there is no match, Filmrail spaces the cutaways by pace. It does not identify arbitrary objects in the footage. Transition sounds are quiet filtered noise sweeps. Mute overrides them.
- Attach a reference to match framing and duration. Filmrail samples up to a minute of color and scene changes. It uses bounded adjustments to brightness, saturation and warmth unless you explicitly choose a grade. It rotates silent montage sources at detected cuts to avoid cutting through dialogue.
- Open **Timeline** on a completed version. Select a segment to seek, change its source in/out points in seconds, or position the After playhead and split. Reorder or remove segments and choose **Apply cuts** to render another revision. Manual ranges take priority over automatic cuts until reset or new footage is attached.

## Local editing skills

Open **Editing skills** in the sidebar to import or write a Markdown file in each slot. The files live at `backend/skills/<account-id>/global/SKILL.md` and `backend/skills/<account-id>/user-style/SKILL.md`. They are created on save, ignored by Git, and read on each edit. Clearing a slot disables its directions. Use one supported editing instruction per line. Front matter and fenced code are ignored. Files are never executed.

```md
Natural colors
Clean dialogue

## Reels
Two word captions
Zoom on impact lines

## Shorts
Single word captions
Slow zoom out
```

In Auto, matching platform sections override general directions and user style wins ties. Pin a file to give its rules priority, or skip both. Project instructions override file rules. Explicit controls override prompt choices. Use “From prompt” to hand a setting back to the conversation.

## How it works

- `frontend/src/app` owns the workspace and responsive layout. `components` holds the composer, conversation, player and sidebar. `lib/studio.ts` merges history and live updates by run, action and sequence.
- `backend/src/router`, `validation`, `handler` and `middleware` handle requests and streaming. `service` plans the edit, aligns subtitle cues and renders the cut. `repository/history.ts` persists events before sending them to clients. `config`, `lib` and `server` wire up Prisma, FFmpeg and Express.
- A POST to `/projects/:id/runs` starts a revision. The SSE endpoint `/projects/:id/events` sends a history snapshot, buffers changes during replay, then streams new events. Each action keeps a stable ID as its sequence increases. Pending work, skips, failures and encoder progress all come from the worker.
- Neon stores account emails, project names, filenames, prompts, edit settings, clip ranges and event history. `backend/media` stores original files, thumbnails, subtitles, drafts and exports. Back up both locations. The database alone cannot restore a lost media directory.
- New edits and natural-language changes run the selected official CLI on this computer. Its hosted model receives instructions, matching skill rules, a draft plan and cutaway filenames. It returns bounded choices for color, speed, audio, motion, captions and B-roll. Filmrail validates them before rendering. No video, audio, face coordinates or transcripts are sent to the planner. Voice dictation uses the browser’s speech service. A style-only or soundtrack-only revision can reuse a saved plan after the account check.
- Portrait framing uses offline face detection. For groups it compares mouth movement with movement around the cheeks and nose. This is a visual estimate. When movement is ambiguous and everyone cannot fit, the renderer preserves the wide shot.
- Offline analysis uses Python 3.13. Run `npm run setup:analysis` in `backend` once with internet access to install a private environment and download checksum-verified Whisper Small and YuNet weights into `.cache`. Runtime analysis works offline. Source timings and shot coordinates stay in ignored `media` files alongside the original. Removing an asset’s `.speech.json` or `.faces.json` makes the next edit recompute it.
- This version supports up to 12 source clips, 1 GB and one hour per input, and 120 segments. Prefer H.264 MP4 for browser playback. Rendering uses CPU FFmpeg. A stopped API cannot keep a render running. The project history survives a restart.
- External stock search, full reference replication, remote storage and publishing remain outside this version.

## Sample clips

The six silent demonstration clips use slow zooms over photos from Unsplash under the [Unsplash License](https://unsplash.com/license). The sources are [pacific](https://images.unsplash.com/photo-1518837695005-2083093ee35b), [tokyo](https://images.unsplash.com/photo-1519608487953-e999c86e7455), [car](https://images.unsplash.com/photo-1503376780353-7e6692767b70), [lake](https://images.unsplash.com/photo-1470770841072-f978cf4d019e), [desert](https://images.unsplash.com/photo-1500530855697-b586d89ba3ee), [surf](https://images.unsplash.com/photo-1502680390469-be75c86b636f). They are independent of uploaded user footage.
