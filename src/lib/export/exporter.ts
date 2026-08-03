import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
} from 'mediabunny';
import type { ProjectSettings, Track } from '../../types';
import { clipEnd } from '../../types';
import { mediaRuntime } from '../media/mediaRuntime';
import { renderTimelineFrame } from '../media/compositor';

export interface ExportProgress {
  phase: 'audio' | 'video' | 'finalizing';
  progress: number;
}

const EXPORT_SAMPLE_RATE = 48_000;

export async function exportTimeline(
  tracks: Track[],
  project: ProjectSettings,
  duration: number,
  onProgress: (progress: ExportProgress) => void,
): Promise<Blob> {
  if (duration <= 0) throw new Error('Timeline is empty.');

  const format = new Mp4OutputFormat();
  const videoCodec = await getFirstEncodableVideoCodec(format.getSupportedVideoCodecs(), {
    width: project.width,
    height: project.height,
  });
  if (!videoCodec) throw new Error('This browser does not expose a supported video encoder.');

  const audioCodec = await getFirstEncodableAudioCodec(format.getSupportedAudioCodecs());
  const output = new Output({ format, target: new BufferTarget() });
  const canvas = new OffscreenCanvas(project.width, project.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create export canvas.');

  const videoSource = new CanvasSource(canvas, { codec: videoCodec, bitrate: QUALITY_HIGH });
  output.addVideoTrack(videoSource, { frameRate: project.fps });

  let audioSource: AudioBufferSource | null = null;
  let audioBuffer: AudioBuffer | null = null;
  if (audioCodec) {
    onProgress({ phase: 'audio', progress: 0 });
    audioBuffer = await mixTimelineAudio(tracks, duration, (progress) =>
      onProgress({ phase: 'audio', progress }),
    );
    if (audioBuffer) {
      audioSource = new AudioBufferSource({ codec: audioCodec, bitrate: QUALITY_HIGH });
      output.addAudioTrack(audioSource);
    }
  }

  await output.start();
  const frameCount = Math.ceil(duration * project.fps);
  for (let frame = 0; frame < frameCount; frame++) {
    const time = frame / project.fps;
    await renderTimelineFrame(ctx, tracks, time, project, { exactVideoSeek: true });
    await videoSource.add(time, 1 / project.fps);
    if (frame % 4 === 0) onProgress({ phase: 'video', progress: frame / frameCount });
  }
  videoSource.close();

  if (audioSource && audioBuffer) {
    await audioSource.add(audioBuffer);
    audioSource.close();
  }

  onProgress({ phase: 'finalizing', progress: 1 });
  await output.finalize();
  const buffer = (output.target as BufferTarget).buffer;
  if (!buffer) throw new Error('Export produced no data.');
  return new Blob([buffer], { type: format.mimeType });
}

export async function mixTimelineAudio(
  tracks: Track[],
  duration: number,
  onProgress: (progress: number) => void,
): Promise<AudioBuffer | null> {
  const clips = tracks
    .filter((track) => !track.muted)
    .flatMap((track) => track.clips)
    .filter((clip) => {
      if (!clip.assetId || clip.volume <= 0) return false;
      return mediaRuntime.getAsset(clip.assetId)?.hasAudio;
    });

  if (clips.length === 0) return null;

  const length = Math.max(1, Math.ceil(duration * EXPORT_SAMPLE_RATE));
  const output = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: EXPORT_SAMPLE_RATE });
  const left = output.getChannelData(0);
  const right = output.getChannelData(1);

  let done = 0;
  for (const clip of clips) {
    const buffer = await mediaRuntime.getAudioBuffer(clip.assetId!);
    if (buffer) {
      const srcLeft = buffer.getChannelData(0);
      const srcRight = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : srcLeft;
      const startFrame = Math.round(clip.start * EXPORT_SAMPLE_RATE);
      const maxFrames = Math.min(Math.round(clip.duration * EXPORT_SAMPLE_RATE), length - startFrame);
      const rate = (buffer.sampleRate / EXPORT_SAMPLE_RATE) * clip.speed;

      for (let i = 0; i < maxFrames; i++) {
        const sourceFrame = Math.floor(clip.inPoint * buffer.sampleRate + i * rate);
        if (sourceFrame >= srcLeft.length) break;
        const targetFrame = startFrame + i;
        if (targetFrame < 0 || targetFrame >= length) continue;
        left[targetFrame] += srcLeft[sourceFrame] * clip.volume;
        right[targetFrame] += srcRight[sourceFrame] * clip.volume;
      }
    }
    done += 1;
    onProgress(done / clips.length);
  }

  for (let i = 0; i < length; i++) {
    left[i] = Math.tanh(left[i]);
    right[i] = Math.tanh(right[i]);
  }
  return output;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function suggestedExportDuration(tracks: Track[]): number {
  return tracks.reduce((max, track) => Math.max(max, ...track.clips.map((clip) => clipEnd(clip)), 0), 0);
}
