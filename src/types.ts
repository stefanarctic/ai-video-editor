export type MediaKind = 'video' | 'audio' | 'image';
export type ClipKind = MediaKind | 'text';
export type TrackKind = 'video' | 'audio';
export type FitMode = 'contain' | 'cover';

export interface AiProvenance {
  prompt: string;
  model: string;
  generatedAt: number;
  provider: string;
}

export interface MediaAsset {
  id: string;
  name: string;
  kind: MediaKind;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
  size: number;
  objectUrl: string;
  thumbnailUrl: string | null;
  ai: AiProvenance | null;
}

export interface ClipTransform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  fit: FitMode;
}

export interface TextStyle {
  content: string;
  fontSize: number;
  color: string;
  fontFamily: string;
  bold: boolean;
  background: boolean;
}

export interface TimelineClip {
  id: string;
  kind: ClipKind;
  assetId: string | null;
  name: string;
  start: number;
  duration: number;
  inPoint: number;
  speed: number;
  volume: number;
  opacity: number;
  transform: ClipTransform;
  text: TextStyle | null;
}

export interface Track {
  id: string;
  kind: TrackKind;
  name: string;
  muted: boolean;
  hidden: boolean;
  clips: TimelineClip[];
}

export interface ProjectSettings {
  name: string;
  width: number;
  height: number;
  fps: number;
}

export interface CaptionSegment {
  start: number;
  end: number;
  text: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: number;
}

export const DEFAULT_TRANSFORM: ClipTransform = {
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  fit: 'contain',
};

export const DEFAULT_TEXT_STYLE: TextStyle = {
  content: 'Text',
  fontSize: 64,
  color: '#ffffff',
  fontFamily: 'Inter, system-ui, sans-serif',
  bold: true,
  background: false,
};

export const DEFAULT_CAPTION_STYLE: TextStyle = {
  ...DEFAULT_TEXT_STYLE,
  content: 'Caption',
  fontSize: 46,
  background: true,
};

export function clipEnd(clip: TimelineClip): number {
  return clip.start + clip.duration;
}

export function sourceTimeAt(clip: TimelineClip, timelineTime: number): number {
  return clip.inPoint + Math.max(0, timelineTime - clip.start) * clip.speed;
}

export function isVisualClip(clip: TimelineClip): boolean {
  return clip.kind === 'video' || clip.kind === 'image' || clip.kind === 'text';
}

export function maxClipDuration(clip: TimelineClip, assetDuration: number): number {
  if (clip.kind === 'image' || clip.kind === 'text') return Number.POSITIVE_INFINITY;
  return Math.max(0.05, (assetDuration - clip.inPoint) / Math.max(0.05, clip.speed));
}
