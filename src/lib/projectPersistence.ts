import type { ChatMessage, ProjectSettings, Track } from '../types';
import { useChatStore } from '../stores/chatStore';
import { useMediaStore } from '../stores/mediaStore';
import { usePlaybackStore } from '../stores/playbackStore';
import { useProjectStore } from '../stores/projectStore';
import { useTimelineStore } from '../stores/timelineStore';

const STORAGE_KEY = 'ai-video-editor:project-v1';
const SAVE_DEBOUNCE_MS = 400;

export interface SavedProject {
  version: 1;
  savedAt: number;
  project: ProjectSettings;
  tracks: Track[];
  selectedClipId: string | null;
  currentTime: number;
  chat: ChatMessage[];
}

export function loadProjectFromStorage(): boolean {
  const saved = readSavedProject();
  if (!saved) return false;

  const assetIds = new Set(useMediaStore.getState().assets.map((asset) => asset.id));
  const tracks = sanitizeTracks(saved.tracks, assetIds);
  const selectedClipId = findClipId(tracks, saved.selectedClipId) ? saved.selectedClipId : null;

  useProjectStore.getState().load(saved.project);
  useTimelineStore.getState().loadTracks(tracks, selectedClipId);
  useChatStore.getState().loadMessages(saved.chat);
  usePlaybackStore.getState().seek(saved.currentTime);
  usePlaybackStore.getState().setPlaying(false);
  return true;
}

export function startProjectAutosave(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    writeSavedProject(collectProjectSnapshot());
  };

  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, SAVE_DEBOUNCE_MS);
  };

  const unsubscribers = [
    useProjectStore.subscribe(schedule),
    useTimelineStore.subscribe(schedule),
    useChatStore.subscribe(schedule),
    usePlaybackStore.subscribe((state, prev) => {
      // Avoid writing on every animation-frame clock tick while playing.
      if (state.seekVersion !== prev.seekVersion || (!state.playing && prev.playing)) {
        schedule();
      }
    }),
  ];

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') flush();
  };

  window.addEventListener('beforeunload', flush);
  document.addEventListener('visibilitychange', onVisibilityChange);

  return () => {
    if (timer) clearTimeout(timer);
    window.removeEventListener('beforeunload', flush);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    for (const unsubscribe of unsubscribers) unsubscribe();
  };
}

export function collectProjectSnapshot(): SavedProject {
  const project = useProjectStore.getState();
  const timeline = useTimelineStore.getState();
  const chat = useChatStore.getState();
  const playback = usePlaybackStore.getState();

  return {
    version: 1,
    savedAt: Date.now(),
    project: {
      name: project.name,
      width: project.width,
      height: project.height,
      fps: project.fps,
    },
    tracks: structuredClone(timeline.tracks),
    selectedClipId: timeline.selectedClipId,
    currentTime: playback.currentTime,
    chat: structuredClone(chat.messages),
  };
}

function readSavedProject(): SavedProject | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isSavedProject(parsed) ? parsed : null;
  } catch (error) {
    console.warn('Could not read saved project', error);
    return null;
  }
}

function writeSavedProject(snapshot: SavedProject): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch (error) {
    console.warn('Could not save project', error);
  }
}

function sanitizeTracks(tracks: Track[], assetIds: Set<string>): Track[] {
  return tracks.map((track) => ({
    ...track,
    clips: track.clips.filter((clip) => clip.assetId === null || assetIds.has(clip.assetId)),
  }));
}

function findClipId(tracks: Track[], clipId: string | null): boolean {
  if (!clipId) return false;
  return tracks.some((track) => track.clips.some((clip) => clip.id === clipId));
}

function isSavedProject(value: unknown): value is SavedProject {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<SavedProject>;
  return (
    candidate.version === 1 &&
    isProjectSettings(candidate.project) &&
    Array.isArray(candidate.tracks) &&
    Array.isArray(candidate.chat) &&
    (candidate.selectedClipId === null || typeof candidate.selectedClipId === 'string') &&
    typeof candidate.currentTime === 'number'
  );
}

function isProjectSettings(value: unknown): value is ProjectSettings {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<ProjectSettings>;
  return (
    typeof candidate.name === 'string' &&
    typeof candidate.width === 'number' &&
    typeof candidate.height === 'number' &&
    typeof candidate.fps === 'number'
  );
}
