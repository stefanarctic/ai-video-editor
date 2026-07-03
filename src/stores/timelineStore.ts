import { create } from 'zustand';
import type { Clip, MediaAsset, Track, TrackKind } from '../types';
import { DEFAULT_TEXT_STYLE, DEFAULT_TRANSFORM, clipEnd, maxClipDuration, sourceTimeAt } from '../types';
import { uid, clamp } from '../lib/util';
import { mediaEngine } from '../lib/mediaEngine';

const MAX_HISTORY = 100;
const DEFAULT_IMAGE_DURATION = 4;
const DEFAULT_TEXT_DURATION = 4;

interface TimelineState {
  tracks: Track[];
  selectedClipId: string | null;
  past: Track[][];
  future: Track[][];

  addTrack: (kind: TrackKind) => void;
  removeTrack: (trackId: string) => void;
  toggleTrackMuted: (trackId: string) => void;
  toggleTrackHidden: (trackId: string) => void;

  addClipFromAsset: (asset: MediaAsset, trackId: string | null, start: number) => void;
  addTextClip: (start: number) => void;
  moveClip: (clipId: string, newStart: number, newTrackId?: string) => void;
  trimClip: (clipId: string, edge: 'start' | 'end', newTime: number) => void;
  splitClipAt: (clipId: string, time: number) => void;
  deleteClip: (clipId: string) => void;
  updateClip: (clipId: string, patch: Partial<Clip>) => void;
  selectClip: (clipId: string | null) => void;

  /** Snapshot current tracks for undo. Call before a mutation batch. */
  commit: () => void;
  undo: () => void;
  redo: () => void;

  getClip: (clipId: string) => { clip: Clip; track: Track } | null;
  totalDuration: () => number;
}

function cloneTracks(tracks: Track[]): Track[] {
  return structuredClone(tracks);
}

function makeDefaultTracks(): Track[] {
  return [
    { id: uid('track_'), kind: 'video', name: 'V2', muted: false, hidden: false, clips: [] },
    { id: uid('track_'), kind: 'video', name: 'V1', muted: false, hidden: false, clips: [] },
    { id: uid('track_'), kind: 'audio', name: 'A1', muted: false, hidden: false, clips: [] },
  ];
}

export const useTimelineStore = create<TimelineState>((set, get) => ({
  tracks: makeDefaultTracks(),
  selectedClipId: null,
  past: [],
  future: [],

  commit: () =>
    set((s) => ({
      past: [...s.past.slice(-MAX_HISTORY + 1), cloneTracks(s.tracks)],
      future: [],
    })),

  undo: () =>
    set((s) => {
      if (s.past.length === 0) return s;
      const prev = s.past[s.past.length - 1];
      return {
        tracks: prev,
        past: s.past.slice(0, -1),
        future: [cloneTracks(s.tracks), ...s.future],
        selectedClipId: null,
      };
    }),

  redo: () =>
    set((s) => {
      if (s.future.length === 0) return s;
      const next = s.future[0];
      return {
        tracks: next,
        past: [...s.past, cloneTracks(s.tracks)],
        future: s.future.slice(1),
        selectedClipId: null,
      };
    }),

  addTrack: (kind) => {
    get().commit();
    set((s) => {
      const count = s.tracks.filter((t) => t.kind === kind).length + 1;
      const track: Track = {
        id: uid('track_'),
        kind,
        name: `${kind === 'video' ? 'V' : 'A'}${count}`,
        muted: false,
        hidden: false,
        clips: [],
      };
      // Video tracks stack on top, audio tracks at the bottom
      return kind === 'video'
        ? { tracks: [track, ...s.tracks] }
        : { tracks: [...s.tracks, track] };
    });
  },

  removeTrack: (trackId) => {
    get().commit();
    set((s) => ({ tracks: s.tracks.filter((t) => t.id !== trackId) }));
  },

  toggleTrackMuted: (trackId) =>
    set((s) => ({
      tracks: s.tracks.map((t) => (t.id === trackId ? { ...t, muted: !t.muted } : t)),
    })),

  toggleTrackHidden: (trackId) =>
    set((s) => ({
      tracks: s.tracks.map((t) => (t.id === trackId ? { ...t, hidden: !t.hidden } : t)),
    })),

  addClipFromAsset: (asset, trackId, start) => {
    get().commit();
    set((s) => {
      const kind = asset.type === 'image' ? 'image' : asset.type;
      const wantedTrackKind: TrackKind = asset.type === 'audio' ? 'audio' : 'video';
      let track = trackId ? s.tracks.find((t) => t.id === trackId) : undefined;
      if (!track || track.kind !== wantedTrackKind) {
        track = s.tracks.find((t) => t.kind === wantedTrackKind);
      }
      if (!track) return s;

      const clip: Clip = {
        id: uid('clip_'),
        kind,
        assetId: asset.id,
        name: asset.name,
        start: Math.max(0, start),
        duration: asset.type === 'image' ? DEFAULT_IMAGE_DURATION : asset.duration,
        inPoint: 0,
        speed: 1,
        opacity: 1,
        volume: 1,
        transform: { ...DEFAULT_TRANSFORM },
        text: null,
      };
      const tid = track.id;
      return {
        tracks: s.tracks.map((t) => (t.id === tid ? { ...t, clips: [...t.clips, clip] } : t)),
        selectedClipId: clip.id,
      };
    });
  },

  addTextClip: (start) => {
    get().commit();
    set((s) => {
      const track = s.tracks.find((t) => t.kind === 'video');
      if (!track) return s;
      const clip: Clip = {
        id: uid('clip_'),
        kind: 'text',
        assetId: null,
        name: 'Text',
        start: Math.max(0, start),
        duration: DEFAULT_TEXT_DURATION,
        inPoint: 0,
        speed: 1,
        opacity: 1,
        volume: 1,
        transform: { ...DEFAULT_TRANSFORM },
        text: { ...DEFAULT_TEXT_STYLE },
      };
      return {
        tracks: s.tracks.map((t) => (t.id === track.id ? { ...t, clips: [...t.clips, clip] } : t)),
        selectedClipId: clip.id,
      };
    });
  },

  moveClip: (clipId, newStart, newTrackId) =>
    set((s) => {
      const found = findClip(s.tracks, clipId);
      if (!found) return s;
      const { clip, track } = found;
      const targetTrack = newTrackId ? s.tracks.find((t) => t.id === newTrackId) : track;
      if (!targetTrack || targetTrack.kind !== track.kind) return s;

      const updated: Clip = { ...clip, start: Math.max(0, newStart) };
      return {
        tracks: s.tracks.map((t) => {
          let clips = t.clips;
          if (t.id === track.id) clips = clips.filter((c) => c.id !== clipId);
          if (t.id === targetTrack.id) clips = [...clips, updated];
          return clips === t.clips ? t : { ...t, clips };
        }),
      };
    }),

  trimClip: (clipId, edge, newTime) =>
    set((s) => {
      const found = findClip(s.tracks, clipId);
      if (!found) return s;
      const { clip } = found;
      const asset = clip.assetId ? mediaEngine.getAsset(clip.assetId) : null;
      const assetDuration = asset?.duration ?? Infinity;
      let updated: Clip;

      if (edge === 'start') {
        const maxStart = clipEnd(clip) - 0.05;
        const minStart = Math.max(0, clip.start - clip.inPoint / clip.speed);
        const start = clamp(newTime, clip.kind === 'image' || clip.kind === 'text' ? 0 : minStart, maxStart);
        const delta = start - clip.start;
        updated = {
          ...clip,
          start,
          duration: clip.duration - delta,
          inPoint: clip.kind === 'image' || clip.kind === 'text' ? 0 : clip.inPoint + delta * clip.speed,
        };
      } else {
        const maxDur = maxClipDuration(clip, assetDuration);
        const duration = clamp(newTime - clip.start, 0.05, maxDur);
        updated = { ...clip, duration };
      }
      return { tracks: replaceClip(s.tracks, updated) };
    }),

  splitClipAt: (clipId, time) => {
    const found = findClip(get().tracks, clipId);
    if (!found) return;
    const { clip, track } = found;
    if (time <= clip.start + 0.05 || time >= clipEnd(clip) - 0.05) return;

    get().commit();
    set((s) => {
      const left: Clip = { ...clip, duration: time - clip.start };
      const right: Clip = {
        ...clip,
        id: uid('clip_'),
        start: time,
        duration: clipEnd(clip) - time,
        inPoint: clip.kind === 'image' || clip.kind === 'text' ? clip.inPoint : sourceTimeAt(clip, time),
      };
      return {
        tracks: s.tracks.map((t) =>
          t.id === track.id
            ? { ...t, clips: t.clips.flatMap((c) => (c.id === clipId ? [left, right] : [c])) }
            : t,
        ),
        selectedClipId: right.id,
      };
    });
  },

  deleteClip: (clipId) => {
    get().commit();
    set((s) => ({
      tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.id !== clipId) })),
      selectedClipId: s.selectedClipId === clipId ? null : s.selectedClipId,
    }));
  },

  updateClip: (clipId, patch) =>
    set((s) => {
      const found = findClip(s.tracks, clipId);
      if (!found) return s;
      return { tracks: replaceClip(s.tracks, { ...found.clip, ...patch }) };
    }),

  selectClip: (clipId) => set({ selectedClipId: clipId }),

  getClip: (clipId) => findClip(get().tracks, clipId),

  totalDuration: () => {
    let max = 0;
    for (const track of get().tracks) {
      for (const clip of track.clips) max = Math.max(max, clipEnd(clip));
    }
    return max;
  },
}));

function findClip(tracks: Track[], clipId: string): { clip: Clip; track: Track } | null {
  for (const track of tracks) {
    const clip = track.clips.find((c) => c.id === clipId);
    if (clip) return { clip, track };
  }
  return null;
}

function replaceClip(tracks: Track[], updated: Clip): Track[] {
  return tracks.map((t) =>
    t.clips.some((c) => c.id === updated.id)
      ? { ...t, clips: t.clips.map((c) => (c.id === updated.id ? updated : c)) }
      : t,
  );
}
