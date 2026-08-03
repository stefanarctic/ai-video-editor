import type { CaptionSegment, MediaKind } from '../../types';

export interface MediaGenerationRequest {
  prompt: string;
  kind: MediaKind;
  duration?: number;
}

export interface GeneratedMedia {
  blob: Blob;
  filename: string;
  model: string;
  provider: string;
}

export interface MediaGenerationAdapter {
  id: string;
  label: string;
  generate: (request: MediaGenerationRequest) => Promise<GeneratedMedia>;
}

export interface SpeechToTextAdapter {
  id: string;
  label: string;
  transcribe: (duration: number, hint?: string) => Promise<CaptionSegment[]>;
}

export interface MusicGenerationAdapter {
  id: string;
  label: string;
  generate: (prompt: string, duration: number) => Promise<GeneratedMedia>;
}

export interface ChatAdapter {
  id: string;
  label: string;
  respond: (prompt: string) => Promise<string>;
}
