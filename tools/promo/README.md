# AbLab3D Promo Video Pipeline (9:16 TikTok / Reels)

100% scripted, repeatable 1080×1920 promo video generator (English UI, ~32s @ 120 BPM, dev-only `?aa` MSAA, virtual horizontal camera pan via FFmpeg `sendcmd`, subtle `"AbLab3D · link in bio"` end badge).

## Prerequisites

- AbLab3D dev server running (`npm run dev` in the repo root → `http://localhost:5173`)
- Google Chrome installed
- `ffmpeg` on `PATH`
- Dependencies installed once in this isolated folder (`npm install` inside `tools/promo/`)

## Usage

```sh
# 1. Record 960 frames (32s @ 30fps) from http://localhost:5173/?aa
npm run record

# 2. Render 1080x1920 MP4 (muted, ready for native TikTok/Reels audio)
npm run render

# Or render with a local royalty-free MP3 track mixed in (auto fade-in/out):
node render.mjs --music path/to/track.mp3
```

Output file: `tools/promo/out/ablab3d-promo-en-9x16.mp4` (gitignored).

## Suggested 120 BPM Audio Searches (TikTok / Instagram Reels Library)

Cuts are timed to **120 BPM** (2s bars), so pick any upbeat instrumental track around 118–122 BPM directly inside Reels/TikTok:
- `120 BPM instrumental electronic`
- `120 BPM upbeat technology`
- `120 BPM minimal house instrumental`
- `120 BPM lofi upbeat instrumental`
