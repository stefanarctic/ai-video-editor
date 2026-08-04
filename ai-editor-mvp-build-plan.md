# AI Video Editor — MVP Rebuild Summary

Internal notes on the core rebuild. See [README.md](./README.md) for the product overview.

## Goal

Reset the partially working editor and rebuild a reliable core first: local media import, timeline editing, canvas preview, synchronized audio playback, MP4 export, and a mock AI layer that uses the same timeline operations as the UI.

## What Was Rebuilt

- Replaced the old app source with a cleaner React/Zustand structure while preserving project config, docs, dependencies, and the Vite entrypoint.
- Rebuilt project, media, timeline, playback, and chat stores around a simpler shared model in `src/types.ts`.
- Added a new media runtime in `src/lib/media/mediaRuntime.ts` for object URLs, metadata, thumbnails, hidden video elements, image loading, audio decoding, and cleanup.
- Added a single-clock playback path in `src/components/PreviewPanel.tsx` and `src/lib/media/audioPlayback.ts`; play/pause/seek now stop and reschedule audio instead of letting old nodes drift.
- Added a shared compositor in `src/lib/media/compositor.ts` for preview and export rendering.
- Corrected paused preview rendering so video frames are sought before drawing and stale async renders cannot overwrite the latest canvas frame.
- Fixed the zero-seek frame loading path and added a poster-image fallback so preview does not stay black while the browser decodes the video frame.
- Fixed playback instability by letting hidden video elements play normally during preview instead of seeking them on every animation frame.
- Moved playback rendering into the playback `requestAnimationFrame` loop so React state updates no longer start competing async renders every frame.
- Added a development HMR reload guard for the media runtime so imported asset state cannot survive after the runtime map has been reset.
- Added `scripts/preview-check.mjs`, a Chrome DevTools smoke test that imports a synthetic video and verifies the preview canvas changes while playing.
- Simplified interactive preview: paused/seeked frames render through the exact canvas compositor, while playback uses a visible `<video>` element for the active video clip with a canvas overlay.
- Replaced the interactive preview path with the simple visible `<video>` plus range-slider pattern from the standalone test.
- Added deterministic export in `src/lib/export/exporter.ts` using the compositor and a timeline audio mixer.
- Rebuilt UI panels: media bin, chat, mock generation, preview, inspector, timeline, top bar, and export dialog.
- Added provider-agnostic mock AI adapters and editor tools for rough cuts, captions, music, selected-clip edits, and mock generated media.

## Implemented MVP Features

- Import local video, audio, and image files.
- Drag or double-click media into the timeline.
- Multi-track timeline with video/audio tracks.
- Add text clips.
- Select, move, trim, split, delete, mute/hide tracks, and undo/redo timeline edits.
- Canvas preview with image, video, and text compositing.
- Audio playback scheduled from one timeline clock, including audio inside video clips.
- MP4 export with rendered frames and mixed timeline audio.
- Mock AI chat commands:
  - Assemble a rough cut.
  - Add captions/subtitles.
  - Add mock background music.
  - Split/delete/move/trim the selected clip.
  - Generate mock media.
- Mock AI generation panel for image/audio plus captions/music shortcuts.

## Verification

- `npm run lint`: passed.
- `npm run build`: passed.
- After the preview-frame correction, `npm run lint` and `npm run build` passed again.
- After the zero-seek/poster fallback correction, `npm run lint` and `npm run build` passed again.
- After the stable playback correction, `npm run lint` and `npm run build` passed again.
- After moving playback rendering into the playback loop, `npm run lint` and `npm run build` passed again.
- The preview smoke test passed on both `http://localhost:5173/` and `http://localhost:5174/`.
- After switching playback to direct video preview, lint/build passed and the preview smoke test passed on `http://localhost:5174/`.
- After integrating the simple video/range preview pattern, lint/build passed and the preview smoke test passed on `http://localhost:5174/`.
- IDE diagnostics for `src`: no linter errors found.

Browser smoke-test checklist still recommended:

- Import at least one video with audio, one standalone audio file, and one image.
- Seek, play, pause, and seek while playing to confirm audio stays aligned.
- Drag, trim, split, delete, undo, and redo clips.
- Add text/captions and confirm they render in preview.
- Use chat to assemble a rough cut and add music/captions.
- Export MP4 and inspect the downloaded file.

## Follow-Up Work

- Add project persistence with IndexedDB/OPFS.
- Replace mock adapters with real provider adapters for chat, image/video generation, music, and speech-to-text.
- Add waveform rendering and better video frame accuracy for preview.
- Add transitions, keyframes, effects, color tools, and templates.
- Add smart search, scene detection, filler removal, and auto reframe.
- Add a future MCP/local-agent control surface once the core editor is stable in browser use.
