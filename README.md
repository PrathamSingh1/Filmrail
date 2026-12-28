# Filmrail

Filmrail opens directly into a single-user video editing workspace. The Next.js frontend and Express API have independent npm projects. There is no root workspace or Turborepo.

## Run locally

Use Node 24, PostgreSQL and an FFmpeg build with ffprobe, libx264, drawtext and subtitles on PATH. Run one API instance per database. Both services bind to loopback.

Put your Neon PostgreSQL connection string in `backend/.env` as `DATABASE_URL`. Prisma 7 uses the dedicated `filmrail` schema. The runtime keeps the supplied pooled endpoint. The migration config derives Neon’s direct endpoint for DDL.

In the first terminal, run

```sh
cd backend
npm ci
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

## Try an edit

1. Pick a starter project, select media thumbnails or drop clips into the composer. A reference video sets the aspect ratio and a duration limit.
2. Try “Make a 12 second vertical edit with a warm grade and a fade. Add title \"Arrival\".” Low, Medium and High set the longest output edge to 854, 1280 or 1920 pixels.
3. Expand an action to see its result. The player switches from the original to a short draft and then to the finished MP4. Open Timeline to seek to a segment.
4. During a render, try “Make it monochrome and remove the title.” Filmrail interrupts the worker, keeps the sources and prior instructions, and renders a new revision. Open a saved project to see previous runs and their outputs.

## Editing controls

- Choose **Edit** beside the effort selector. Pick Instagram Reels or YouTube Shorts for a vertical 9∶16 crop. English Whisper supplies word timestamps. Choose one word or up to two per caption. Both profiles reserve space below the text. Shorts shifts captions left of the action rail. Reels centers them a little higher. These are conservative presets informed by [Reels guidance](https://quelta.ai/tools/safe-zones/instagram-reels/) and [YouTube vertical video guidance](https://support.google.com/google-ads/answer/13547298). Actual overlays vary by app and device.
- Try “Slow zoom out”, “Zoom on impact lines” or “Zoom on \"the secret\"”. Impact mode uses the transcript, punctuation, pauses and emphasis words. Quoted phrases need a matching transcript. Unmatched phrases leave the camera still. The captions remain stationary.
- Attach your main clip first and give the remaining clips descriptive filenames. Ask for “B-roll and sound effects”. The editor ranks attached filenames against the prompt or nearby dialogue and overlays short cutaways. Transition sounds are quiet filtered noise sweeps. Mute overrides them.
- Attach a reference to match framing and duration. Filmrail samples up to a minute of color and scene changes. It uses bounded adjustments to brightness, saturation and warmth unless you explicitly choose a grade. It rotates silent montage sources at detected cuts to avoid cutting through dialogue.
- Open **Timeline** on the latest completed version. Select a segment to seek, change its source in/out points in seconds, or position the After playhead and split. Reorder or remove segments and choose **Apply cuts** to render another revision. Manual ranges take priority over automatic cuts until reset or new footage is attached.

## Local editing skills

Open **Editing skills** in the sidebar to import or write a Markdown file in each slot. The files live at `backend/skills/global/SKILL.md` and `backend/skills/user-style/SKILL.md`. They are created on save, ignored by Git, and read on each edit. Clearing a slot disables its directions. Use one supported editing instruction per line. Front matter and fenced code are ignored. Files are never executed.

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
- `backend/src/router`, `validation`, `handler` and `middleware` handle requests and streaming. `service` plans the edit, transcribes speech and renders the cut. `repository/history.ts` persists events before sending them to clients. `config`, `lib` and `server` wire up Prisma, FFmpeg and Express.
- A POST to `/projects/:id/runs` starts a revision. The SSE endpoint `/projects/:id/events` sends a history snapshot, buffers changes during replay, then streams new events. Each action keeps a stable ID as its sequence increases. Pending work, skips, failures and encoder progress all come from the worker.
- Neon stores project names, filenames, prompts, edit settings, clip ranges and event history. `backend/media` stores original files, thumbnails, subtitles, drafts and exports. Back up both locations. The database alone cannot restore a lost media directory.
- MiniLM and BGE Small classify the requested color treatment locally. Explicit editing commands control duration, framing, speed, clip order, fades, quoted titles, dialogue cleanup, pause removal, muting and English Whisper captions. First use downloads model weights into `backend/.cache/models`. Browser voice input can send speech to the browser provider.
- This version supports up to 12 source clips, 1 GB and one hour per input, and 120 segments. Prefer H.264 MP4 for browser playback. Rendering uses CPU FFmpeg. A stopped API cannot keep a render running. The project history survives a restart.
- The editor has no authentication or remote media storage. Keep it on the local machine. The planner uses local embeddings and a bounded set of commands. External stock search, full reference replication and publishing remain outside this version.

## Sample clips

The six silent demonstration clips use slow zooms over photos from Unsplash under the [Unsplash License](https://unsplash.com/license). The sources are [pacific](https://images.unsplash.com/photo-1518837695005-2083093ee35b), [tokyo](https://images.unsplash.com/photo-1519608487953-e999c86e7455), [car](https://images.unsplash.com/photo-1503376780353-7e6692767b70), [lake](https://images.unsplash.com/photo-1470770841072-f978cf4d019e), [desert](https://images.unsplash.com/photo-1500530855697-b586d89ba3ee), [surf](https://images.unsplash.com/photo-1502680390469-be75c86b636f). They are independent of uploaded user footage.
