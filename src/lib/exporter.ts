import {
  Output,
  Mp4OutputFormat,
  BufferTarget,
  CanvasSource,
  AudioBufferSource,
  QUALITY_HIGH,
  getFirstEncodableVideoCodec,
  getFirstEncodableAudioCodec,
} from 'mediabunny';
import type { ProjectSettings, Track } from '../types';
import { clipEnd } from '../types';
import { renderCompositeFrame } from './compositor';
import { mediaEngine } from './mediaEngine';

export interface ExportProgress {
  phase: 'audio' | 'video' | 'finalizing';
  /** 0..1 */
  progress: number;
}

export async function exportProject(
  tracks: Track[],
  project: ProjectSettings,
  duration: number,
  onProgress: (p: ExportProgress) => void,
): Promise<Blob> {
  if (duration <= 0) throw new Error('Timeline is empty — nothing to export.');

  const format = new Mp4OutputFormat();
  const videoCodec = await getFirstEncodableVideoCodec(format.getSupportedVideoCodecs(), {
    width: project.width,
    height: project.height,
  });
  if (!videoCodec) throw new Error('No supported video encoder found in this browser.');
  const audioCodec = await getFirstEncodableAudioCodec(format.getSupportedAudioCodecs());

  const output = new Output({ format, target: new BufferTarget() });

  const canvas = new OffscreenCanvas(project.width, project.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create rendering context.');

  const videoSource = new CanvasSource(canvas, { codec: videoCodec, bitrate: QUALITY_HIGH });
  output.addVideoTrack(videoSource, { frameRate: project.fps });

  // Mix all audio into one buffer ahead of time
  let audioSource: AudioBufferSource | null = null;
  let mixedAudio: AudioBuffer | null = null;
  if (audioCodec) {
    onProgress({ phase: 'audio', progress: 0 });
    mixedAudio = await mixTimelineAudio(tracks, duration, (p) =>
      onProgress({ phase: 'audio', progress: p }),
    );
    if (mixedAudio) {
      audioSource = new AudioBufferSource({ codec: audioCodec, bitrate: QUALITY_HIGH });
      output.addAudioTrack(audioSource);
    }
  }

  await output.start();

  const totalFrames = Math.ceil(duration * project.fps);
  for (let frame = 0; frame < totalFrames; frame++) {
    const t = frame / project.fps;
    await renderCompositeFrame(ctx, tracks, t, project);
    await videoSource.add(t, 1 / project.fps);
    if (frame % 5 === 0) {
      onProgress({ phase: 'video', progress: frame / totalFrames });
    }
  }
  videoSource.close();

  if (audioSource && mixedAudio) {
    await audioSource.add(mixedAudio);
    audioSource.close();
  }

  onProgress({ phase: 'finalizing', progress: 1 });
  await output.finalize();

  const buffer = (output.target as BufferTarget).buffer;
  if (!buffer) throw new Error('Export produced no data.');
  return new Blob([buffer], { type: format.mimeType });
}

const EXPORT_SAMPLE_RATE = 48000;

async function mixTimelineAudio(
  tracks: Track[],
  duration: number,
  onProgress: (p: number) => void,
): Promise<AudioBuffer | null> {
  const audioClips: { trackMuted: boolean; clip: Track['clips'][number] }[] = [];
  for (const track of tracks) {
    if (track.muted) continue;
    for (const clip of track.clips) {
      if (!clip.assetId || clip.volume <= 0) continue;
      const asset = mediaEngine.getAsset(clip.assetId);
      if (asset?.hasAudio) audioClips.push({ trackMuted: track.muted, clip });
    }
  }
  if (audioClips.length === 0) return null;

  const length = Math.ceil(duration * EXPORT_SAMPLE_RATE);
  const mix = new AudioBuffer({ numberOfChannels: 2, length, sampleRate: EXPORT_SAMPLE_RATE });
  const left = mix.getChannelData(0);
  const right = mix.getChannelData(1);

  let done = 0;
  for (const { clip } of audioClips) {
    const buffer = await mediaEngine.getAudioBuffer(clip.assetId!);
    if (buffer) {
      const srcL = buffer.getChannelData(0);
      const srcR = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : srcL;
      const clipStartFrame = Math.round(clip.start * EXPORT_SAMPLE_RATE);
      const clipFrames = Math.min(
        Math.round(clip.duration * EXPORT_SAMPLE_RATE),
        length - clipStartFrame,
      );
      const rate = (buffer.sampleRate / EXPORT_SAMPLE_RATE) * clip.speed;

      for (let i = 0; i < clipFrames; i++) {
        const srcIndex = Math.floor((clip.inPoint * buffer.sampleRate) + i * rate);
        if (srcIndex >= srcL.length) break;
        const dst = clipStartFrame + i;
        if (dst < 0) continue;
        left[dst] += srcL[srcIndex] * clip.volume;
        right[dst] += srcR[srcIndex] * clip.volume;
      }
    }
    done++;
    onProgress(done / audioClips.length);
  }

  // Soft-clip to avoid harsh distortion when clips overlap
  for (let i = 0; i < length; i++) {
    left[i] = Math.tanh(left[i]);
    right[i] = Math.tanh(right[i]);
  }
  return mix;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function suggestedExportDuration(tracks: Track[]): number {
  let max = 0;
  for (const track of tracks) {
    for (const clip of track.clips) max = Math.max(max, clipEnd(clip));
  }
  return max;
}
