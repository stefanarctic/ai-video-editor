import { create } from 'zustand';
import type { CaptionSegment, MediaAsset, TimelineClip, Track, TrackKind } from '../types';
import {
  DEFAULT_CAPTION_STYLE,
  DEFAULT_TEXT_STYLE,
  DEFAULT_TRANSFORM,
  clipEnd,
  maxClipDuration,
  sourceTimeAt,
} from '../types';
import { clamp, uid } from '../lib/util';
import { mediaRuntime } from '../lib/media/mediaRuntime';

const MAX_HISTORY = 100;
const DEFAULT_IMAGE_DURATION = 4;
const DEFAULT_TEXT_DURATION = 4;

interface TimelineState {
  tracks: Track[];
  selectedClipId: string | null;
  past: Track[][];
  future: Track[][];
  commit: () => void;
  undo: () => void;
  redo: () => void;
  addTrack: (kind: TrackKind) => void;
  removeTrack: (trackId: string) => void;
  toggleTrackMuted: (trackId: string) => void;
  toggleTrackHidden: (trackId: string) => void;
  addClipFromAsset: (asset: MediaAsset, trackId: string | null, start: number, commit?: boolean) => string | null;
  addTextClip: (start: number, text?: string, duration?: number, caption?: boolean, commit?: boolean) => string | null;
  addCaptionSegments: (segments: CaptionSegment[]) => void;
  replaceTracks: (tracks: Track[]) => void;
  loadTracks: (tracks: Track[], selectedClipId?: string | null) => void;
  moveClip: (clipId: string, newStart: number, newTrackId?: string) => void;
  trimClip: (clipId: string, edge: 'start' | 'end', newTime: number) => void;
  splitClipAt: (clipId: string, time: number) => void;
  deleteClip: (clipId: string) => void;
  updateClip: (clipId: string, patch: Partial<TimelineClip>) => void;
  selectClip: (clipId: string | null) => void;
  getClip: (clipId: string) => { clip: TimelineClip; track: Track } | null;
  totalDuration: () => number;
}

export const useTimelineStore = create<TimelineState>((set, get) => ({
  tracks: makeDefaultTracks(),
  selectedClipId: null,
  past: [],
  future: [],

  commit: () =>
    set((state) => ({
      past: [...state.past.slice(-MAX_HISTORY + 1), cloneTracks(state.tracks)],
      future: [],
    })),

  undo: () =>
    set((state) => {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return {
        tracks: cloneTracks(previous),
        past: state.past.slice(0, -1),
        future: [cloneTracks(state.tracks), ...state.future],
        selectedClipId: null,
      };
    }),

  redo: () =>
    set((state) => {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      return {
        tracks: cloneTracks(next),
        past: [...state.past, cloneTracks(state.tracks)],
        future: state.future.slice(1),
        selectedClipId: null,
      };
    }),

  addTrack: (kind) => {
    get().commit();
    set((state) => {
      const count = state.tracks.filter((track) => track.kind === kind).length + 1;
      const track: Track = {
        id: uid('track_'),
        kind,
        name: `${kind === 'video' ? 'V' : 'A'}${count}`,
        muted: false,
        hidden: false,
        clips: [],
      };
      return kind === 'video'
        ? { tracks: [track, ...state.tracks] }
        : { tracks: [...state.tracks, track] };
    });
  },

  removeTrack: (trackId) => {
    get().commit();
    set((state) => ({ tracks: state.tracks.filter((track) => track.id !== trackId) }));
  },

  toggleTrackMuted: (trackId) =>
    set((state) => ({
      tracks: state.tracks.map((track) =>
        track.id === trackId ? { ...track, muted: !track.muted } : track,
      ),
    })),

  toggleTrackHidden: (trackId) =>
    set((state) => ({
      tracks: state.tracks.map((track) =>
        track.id === trackId ? { ...track, hidden: !track.hidden } : track,
      ),
    })),

  addClipFromAsset: (asset, trackId, start, shouldCommit = true) => {
    if (shouldCommit) get().commit();
    const clipId = uid('clip_');
    set((state) => {
      const wantedKind: TrackKind = asset.kind === 'audio' ? 'audio' : 'video';
      const track = findTargetTrack(state.tracks, wantedKind, trackId);
      if (!track) return state;
      const clip: TimelineClip = {
        id: clipId,
        kind: asset.kind,
        assetId: asset.id,
        name: asset.name,
        start: Math.max(0, start),
        duration: asset.kind === 'image' ? DEFAULT_IMAGE_DURATION : Math.max(0.05, asset.duration),
        inPoint: 0,
        speed: 1,
        volume: 1,
        opacity: 1,
        transform: { ...DEFAULT_TRANSFORM },
        text: null,
      };
      return {
        tracks: state.tracks.map((item) =>
          item.id === track.id ? { ...item, clips: [...item.clips, clip] } : item,
        ),
        selectedClipId: clip.id,
      };
    });
    return clipId;
  },

  addTextClip: (start, text = 'Text', duration = DEFAULT_TEXT_DURATION, caption = false, shouldCommit = true) => {
    if (shouldCommit) get().commit();
    const clipId = uid('clip_');
    set((state) => {
      const track = findTargetTrack(state.tracks, 'video', null);
      if (!track) return state;
      const style = caption ? DEFAULT_CAPTION_STYLE : DEFAULT_TEXT_STYLE;
      const clip: TimelineClip = {
        id: clipId,
        kind: 'text',
        assetId: null,
        name: caption ? 'Caption' : 'Text',
        start: Math.max(0, start),
        duration: Math.max(0.2, duration),
        inPoint: 0,
        speed: 1,
        volume: 1,
        opacity: 1,
        transform: {
          ...DEFAULT_TRANSFORM,
          y: caption ? 390 : 0,
        },
        text: { ...style, content: text },
      };
      return {
        tracks: state.tracks.map((item) =>
          item.id === track.id ? { ...item, clips: [...item.clips, clip] } : item,
        ),
        selectedClipId: clip.id,
      };
    });
    return clipId;
  },

  addCaptionSegments: (segments) => {
    if (segments.length === 0) return;
    get().commit();
    for (const segment of segments) {
      get().addTextClip(segment.start, segment.text, segment.end - segment.start, true, false);
    }
  },

  replaceTracks: (tracks) => {
    get().commit();
    set({ tracks: cloneTracks(tracks), selectedClipId: null, future: [] });
  },

  loadTracks: (tracks, selectedClipId = null) =>
    set({
      tracks: cloneTracks(tracks),
      selectedClipId,
      past: [],
      future: [],
    }),

  moveClip: (clipId, newStart, newTrackId) =>
    set((state) => {
      const found = findClip(state.tracks, clipId);
      if (!found) return state;
      const targetTrack = newTrackId
        ? state.tracks.find((track) => track.id === newTrackId && track.kind === found.track.kind)
        : found.track;
      if (!targetTrack) return state;
      const updated = { ...found.clip, start: Math.max(0, newStart) };
      return { tracks: moveClipToTrack(state.tracks, found.track.id, targetTrack.id, updated) };
    }),

  trimClip: (clipId, edge, newTime) =>
    set((state) => {
      const found = findClip(state.tracks, clipId);
      if (!found) return state;
      const clip = found.clip;
      const assetDuration = clip.assetId
        ? mediaRuntime.getAsset(clip.assetId)?.duration ?? Number.POSITIVE_INFINITY
        : Number.POSITIVE_INFINITY;
      let updated: TimelineClip;
      if (edge === 'start') {
        const maxStart = clipEnd(clip) - 0.05;
        const minStart = clip.kind === 'image' || clip.kind === 'text'
          ? 0
          : Math.max(0, clip.start - clip.inPoint / clip.speed);
        const start = clamp(newTime, minStart, maxStart);
        const delta = start - clip.start;
        updated = {
          ...clip,
          start,
          duration: clip.duration - delta,
          inPoint: clip.kind === 'image' || clip.kind === 'text' ? 0 : clip.inPoint + delta * clip.speed,
        };
      } else {
        const duration = clamp(newTime - clip.start, 0.05, maxClipDuration(clip, assetDuration));
        updated = { ...clip, duration };
      }
      return { tracks: replaceClip(state.tracks, updated) };
    }),

  splitClipAt: (clipId, time) => {
    const found = findClip(get().tracks, clipId);
    if (!found || time <= found.clip.start + 0.05 || time >= clipEnd(found.clip) - 0.05) return;
    get().commit();
    set((state) => {
      const left = { ...found.clip, duration: time - found.clip.start };
      const right: TimelineClip = {
        ...found.clip,
        id: uid('clip_'),
        start: time,
        duration: clipEnd(found.clip) - time,
        inPoint: found.clip.kind === 'image' || found.clip.kind === 'text'
          ? found.clip.inPoint
          : sourceTimeAt(found.clip, time),
      };
      return {
        tracks: state.tracks.map((track) =>
          track.id === found.track.id
            ? { ...track, clips: track.clips.flatMap((clip) => (clip.id === clipId ? [left, right] : [clip])) }
            : track,
        ),
        selectedClipId: right.id,
      };
    });
  },

  deleteClip: (clipId) => {
    get().commit();
    set((state) => ({
      tracks: state.tracks.map((track) => ({
        ...track,
        clips: track.clips.filter((clip) => clip.id !== clipId),
      })),
      selectedClipId: state.selectedClipId === clipId ? null : state.selectedClipId,
    }));
  },

  updateClip: (clipId, patch) =>
    set((state) => {
      const found = findClip(state.tracks, clipId);
      if (!found) return state;
      return { tracks: replaceClip(state.tracks, { ...found.clip, ...patch }) };
    }),

  selectClip: (clipId) => set({ selectedClipId: clipId }),
  getClip: (clipId) => findClip(get().tracks, clipId),
  totalDuration: () => totalDuration(get().tracks),
}));

export function makeDefaultTracks(): Track[] {
  return [
    { id: uid('track_'), kind: 'video', name: 'V2', muted: false, hidden: false, clips: [] },
    { id: uid('track_'), kind: 'video', name: 'V1', muted: false, hidden: false, clips: [] },
    { id: uid('track_'), kind: 'audio', name: 'A1', muted: false, hidden: false, clips: [] },
  ];
}

export function totalDuration(tracks: Track[]): number {
  return tracks.reduce(
    (max, track) => Math.max(max, ...track.clips.map((clip) => clipEnd(clip)), 0),
    0,
  );
}

function cloneTracks(tracks: Track[]): Track[] {
  return structuredClone(tracks);
}

function findTargetTrack(tracks: Track[], kind: TrackKind, trackId: string | null): Track | null {
  const explicit = trackId ? tracks.find((track) => track.id === trackId && track.kind === kind) : null;
  return explicit ?? tracks.find((track) => track.kind === kind) ?? null;
}

function findClip(tracks: Track[], clipId: string): { clip: TimelineClip; track: Track } | null {
  for (const track of tracks) {
    const clip = track.clips.find((item) => item.id === clipId);
    if (clip) return { clip, track };
  }
  return null;
}

function replaceClip(tracks: Track[], updated: TimelineClip): Track[] {
  return tracks.map((track) =>
    track.clips.some((clip) => clip.id === updated.id)
      ? { ...track, clips: track.clips.map((clip) => (clip.id === updated.id ? updated : clip)) }
      : track,
  );
}

function moveClipToTrack(tracks: Track[], sourceTrackId: string, targetTrackId: string, updated: TimelineClip): Track[] {
  return tracks.map((track) => {
    let clips = track.clips;
    if (track.id === sourceTrackId) clips = clips.filter((clip) => clip.id !== updated.id);
    if (track.id === targetTrackId) clips = [...clips, updated];
    return clips === track.clips ? track : { ...track, clips };
  });
}
