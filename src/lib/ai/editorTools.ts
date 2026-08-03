import type { MediaKind, TimelineClip, Track } from '../../types';
import { DEFAULT_TEXT_STYLE, DEFAULT_TRANSFORM } from '../../types';
import { useMediaStore } from '../../stores/mediaStore';
import { makeDefaultTracks, totalDuration, useTimelineStore } from '../../stores/timelineStore';
import { usePlaybackStore } from '../../stores/playbackStore';
import { uid } from '../util';
import { mockMediaAdapter, mockMusicAdapter, mockSpeechAdapter } from './mockAdapters';

export function autoAssembleTimeline(includeCaptions = false, includeMusic = false): string {
  const assets = useMediaStore.getState().assets;
  const visualAssets = assets.filter((asset) => asset.kind !== 'audio');
  const audioAssets = assets.filter((asset) => asset.kind === 'audio');
  if (visualAssets.length === 0 && audioAssets.length === 0) {
    return 'Import media first, then I can assemble a rough cut.';
  }

  const tracks = makeDefaultTracks();
  const titleTrack = tracks.find((track) => track.kind === 'video');
  const videoTrack = [...tracks].reverse().find((track) => track.kind === 'video');
  const audioTrack = tracks.find((track) => track.kind === 'audio');
  let cursor = 0;

  if (titleTrack) {
    titleTrack.clips.push(makeTextClip('AI rough cut', 0, 2.5, false));
  }

  if (videoTrack) {
    for (const asset of visualAssets) {
      const duration = asset.kind === 'image' ? 3.5 : Math.min(Math.max(1.5, asset.duration), 6);
      videoTrack.clips.push({
        id: uid('clip_'),
        kind: asset.kind,
        assetId: asset.id,
        name: asset.name,
        start: cursor,
        duration,
        inPoint: 0,
        speed: 1,
        volume: 1,
        opacity: 1,
        transform: { ...DEFAULT_TRANSFORM },
        text: null,
      });
      cursor += duration;
    }
  }

  if (audioTrack) {
    for (const asset of audioAssets) {
      audioTrack.clips.push({
        id: uid('clip_'),
        kind: 'audio',
        assetId: asset.id,
        name: asset.name,
        start: 0,
        duration: Math.min(asset.duration, Math.max(cursor, asset.duration)),
        inPoint: 0,
        speed: 1,
        volume: 0.85,
        opacity: 1,
        transform: { ...DEFAULT_TRANSFORM },
        text: null,
      });
    }
  }

  useTimelineStore.getState().replaceTracks(tracks);
  if (includeCaptions) void addMockCaptions();
  if (includeMusic) void addMockMusic('upbeat background music');
  return `Assembled ${visualAssets.length} visual clip(s) and ${audioAssets.length} audio clip(s) into a rough cut.`;
}

export async function addMockCaptions(): Promise<string> {
  const timeline = useTimelineStore.getState();
  const duration = Math.max(4, timeline.totalDuration());
  const names = useMediaStore.getState().assets.map((asset) => asset.name).join(' ');
  const segments = await mockSpeechAdapter.transcribe(duration, names);
  timeline.addCaptionSegments(segments);
  return `Added ${segments.length} subtitle segment(s).`;
}

export async function addMockMusic(prompt: string): Promise<string> {
  const timeline = useTimelineStore.getState();
  const duration = Math.max(8, timeline.totalDuration() || 12);
  const generated = await mockMusicAdapter.generate(prompt, duration);
  const asset = await useMediaStore.getState().addGeneratedBlob(generated.blob, generated.filename, {
    prompt,
    model: generated.model,
    provider: generated.provider,
    generatedAt: Date.now(),
  });
  const audioTrack = timeline.tracks.find((track) => track.kind === 'audio');
  const clipId = timeline.addClipFromAsset(asset, audioTrack?.id ?? null, 0);
  if (clipId) timeline.updateClip(clipId, { volume: 0.42, duration: Math.min(asset.duration, duration) });
  return `Generated ${Math.round(duration)}s of mock music and placed it on the audio track.`;
}

export async function generateMockMedia(prompt: string, kind: MediaKind = 'image'): Promise<string> {
  const generated = await mockMediaAdapter.generate({ prompt, kind });
  const asset = await useMediaStore.getState().addGeneratedBlob(generated.blob, generated.filename, {
    prompt,
    model: generated.model,
    provider: generated.provider,
    generatedAt: Date.now(),
  });
  const timeline = useTimelineStore.getState();
  if (kind !== 'audio') {
    timeline.addClipFromAsset(asset, null, timeline.totalDuration());
  }
  return `Generated mock ${asset.kind} media and added it to the project.`;
}

export function splitSelectedClip(): string {
  const timeline = useTimelineStore.getState();
  const clipId = timeline.selectedClipId;
  if (!clipId) return 'Select a clip first.';
  timeline.splitClipAt(clipId, usePlaybackStore.getState().currentTime);
  return 'Split the selected clip at the playhead.';
}

export function deleteSelectedClip(): string {
  const timeline = useTimelineStore.getState();
  const clipId = timeline.selectedClipId;
  if (!clipId) return 'Select a clip first.';
  timeline.deleteClip(clipId);
  return 'Deleted the selected clip.';
}

export function moveSelectedClip(start: number): string {
  const timeline = useTimelineStore.getState();
  const clipId = timeline.selectedClipId;
  if (!clipId) return 'Select a clip first.';
  timeline.commit();
  timeline.moveClip(clipId, Math.max(0, start));
  return `Moved the selected clip to ${start.toFixed(1)}s.`;
}

export function trimSelectedClip(duration: number): string {
  const timeline = useTimelineStore.getState();
  const clipId = timeline.selectedClipId;
  if (!clipId) return 'Select a clip first.';
  const found = timeline.getClip(clipId);
  if (!found) return 'Could not find the selected clip.';
  timeline.commit();
  timeline.trimClip(clipId, 'end', found.clip.start + Math.max(0.2, duration));
  return `Trimmed the selected clip to ${duration.toFixed(1)}s.`;
}

function makeTextClip(text: string, start: number, duration: number, caption: boolean): TimelineClip {
  return {
    id: uid('clip_'),
    kind: 'text',
    assetId: null,
    name: caption ? 'Caption' : 'Title',
    start,
    duration,
    inPoint: 0,
    speed: 1,
    volume: 1,
    opacity: 1,
    transform: { ...DEFAULT_TRANSFORM, y: caption ? 390 : -300 },
    text: {
      ...DEFAULT_TEXT_STYLE,
      content: text,
      fontSize: caption ? 46 : 72,
      background: caption,
    },
  };
}

export function serializeTimelineSummary(tracks: Track[]): string {
  const clipCount = tracks.reduce((sum, track) => sum + track.clips.length, 0);
  return `${tracks.length} track(s), ${clipCount} clip(s), ${totalDuration(tracks).toFixed(1)}s duration`;
}
