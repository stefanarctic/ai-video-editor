# AI Video Editor

A cross-platform, browser-based AI video editor. All media processing happens locally in the browser via **WebCodecs** (hardware-accelerated decode/encode) — no uploads, no server. Runs on Windows, macOS, and Linux in Chromium-based browsers, and can later be wrapped in Electron for desktop distribution.

## Features

- **Multi-track timeline** — video, image, text, and audio tracks with drag to move, edge-trim, split at playhead, snapping, timeline zoom, undo/redo
- **Real-time preview** — canvas compositing with opacity, scale, position, and rotation, plus synchronized Web Audio playback
- **Media import** — drop in MP4/WebM/MOV/MP3/WAV/images; thumbnails and metadata extracted locally
- **AI assist (mock)** — chat-driven rough cuts, captions, music, and mock media generation that use the same timeline operations as the UI; real provider adapters planned
- **MP4 export** — WebCodecs-encoded H.264 video with mixed AAC audio, rendered entirely client-side

## Stack

| Layer | Choice |
| --- | --- |
| UI | React 19 + TypeScript + Vite |
| State | Zustand (project / media / timeline / playback stores) |
| Media engine | [Mediabunny](https://mediabunny.dev) on WebCodecs |
| Preview | Canvas 2D compositor + Web Audio API |
| Export | Mediabunny `Output` (MP4 mux + WebCodecs encode) |
| AI | Provider-agnostic adapters (mock today; real providers planned) |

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
| Ctrl+scroll (timeline) | Timeline zoom |

## Current limitations

- Projects are in-memory only (no persistence yet — OPFS/IndexedDB planned)
- No transitions, masking, or keyframed animation yet
- Exotic codecs (ProRes, some HEVC) depend on browser decoder support; an ffmpeg.wasm fallback is planned
- Audio waveforms are not rendered on clips yet
- AI generation uses mock adapters pending real provider integrations

## Roadmap

- Project persistence (OPFS + IndexedDB)
- Real AI provider adapters for chat, image/video generation, music, and speech-to-text
- Electron desktop shell with a local MCP server so agents (Claude, Cursor, Codex) can operate the timeline
- Transitions, keyframes, and audio waveforms
- ffmpeg.wasm import fallback for exotic formats

## Docs

- [MVP rebuild summary](./ai-editor-mvp-build-plan.md) — what was rebuilt, verification notes, and follow-up work
