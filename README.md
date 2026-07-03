# AI Video Editor

A cross-platform, browser-based AI video editor inspired by [Palmier Pro](https://www.palmier.io/) — but built on the web platform so it runs on Windows, macOS, and Linux (and can later be wrapped in Electron for desktop distribution).

All media processing happens locally in the browser via **WebCodecs** (hardware-accelerated decode/encode) — no uploads, no server.

## Features

- **Multi-track timeline** — video, image, text, and audio tracks with drag to move, edge-trim, split at playhead, snapping, zoom (Ctrl+scroll), undo/redo
- **Real-time canvas preview** — hardware-decoded frames composited with opacity, scale, position, and rotation, plus synchronized Web Audio playback
- **Media import** — drop in MP4/WebM/MOV/MP3/WAV/images; thumbnails and metadata extracted locally
- **AI generation (BYOK)** — generate images and video via [fal.ai](https://fal.ai) with your own API key; results land in the media bin with prompt + model provenance tracked per asset (Palmier-style)
- **MP4 export** — WebCodecs-encoded H.264/H.265 video with mixed AAC audio, rendered entirely client-side

## Stack

| Layer | Choice |
| --- | --- |
| UI | React 19 + TypeScript + Vite |
| State | Zustand (project / media / timeline / playback stores) |
| Media engine | [Mediabunny](https://mediabunny.dev) on WebCodecs |
| Preview | Canvas 2D compositor + Web Audio API |
| Export | Mediabunny `Output` (MP4 mux + WebCodecs encode) |
| AI | fal.ai queue API (bring your own key) |

## Getting started

```bash
npm install
npm run dev
```

Requires a Chromium-based browser (Chrome/Edge 94+) for full WebCodecs support. Firefox 133+ works for most features.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| Space | Play / pause |
| S | Split selected clip at playhead |
| Delete | Delete selected clip |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Home | Jump to start |
| Ctrl+scroll (timeline) | Zoom |

## Current limitations

- Projects are in-memory only (no persistence yet — OPFS/IndexedDB planned)
- No transitions, masking, or keyframed animation yet
- Exotic codecs (ProRes, some HEVC) depend on browser decoder support; an ffmpeg.wasm fallback is planned
- Audio waveforms are not rendered on clips yet

## Roadmap

- Project persistence (OPFS + IndexedDB)
- Electron desktop shell with a local MCP server so agents (Claude, Cursor, Codex) can operate the timeline
- Transitions, keyframes, and audio waveforms
- ffmpeg.wasm import fallback for exotic formats
"# ai-video-editor" 
"# ai-video-editor" 
