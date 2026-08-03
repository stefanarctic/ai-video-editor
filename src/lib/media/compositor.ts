import type { ProjectSettings, TimelineClip, Track } from '../../types';
import { clipEnd, sourceTimeAt } from '../../types';
import { mediaRuntime, seekMedia } from './mediaRuntime';

type Canvas2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

interface RenderOptions {
  exactVideoSeek?: boolean;
  skipVideo?: boolean;
  transparentBackground?: boolean;
}

export async function renderTimelineFrame(
  ctx: Canvas2D,
  tracks: Track[],
  time: number,
  project: ProjectSettings,
  options: RenderOptions = {},
): Promise<void> {
  ctx.save();
  if (options.transparentBackground) {
    ctx.clearRect(0, 0, project.width, project.height);
  } else {
    ctx.fillStyle = '#05060a';
    ctx.fillRect(0, 0, project.width, project.height);
  }

  const visualTracks = tracks.filter((track) => track.kind === 'video' && !track.hidden);
  for (let i = visualTracks.length - 1; i >= 0; i--) {
    const activeClips = visualTracks[i].clips.filter((clip) => time >= clip.start && time < clipEnd(clip));
    for (const clip of activeClips) {
      await drawClip(ctx, clip, time, project, options);
    }
  }
  ctx.restore();
}

async function drawClip(
  ctx: Canvas2D,
  clip: TimelineClip,
  time: number,
  project: ProjectSettings,
  options: RenderOptions,
): Promise<void> {
  ctx.save();
  ctx.globalAlpha = clip.opacity;
  ctx.translate(project.width / 2 + clip.transform.x, project.height / 2 + clip.transform.y);
  ctx.rotate((clip.transform.rotation * Math.PI) / 180);
  ctx.scale(clip.transform.scale, clip.transform.scale);

  if (clip.kind === 'text' && clip.text) {
    drawText(ctx, clip, project);
  } else if (clip.kind === 'image' && clip.assetId) {
    const image = mediaRuntime.getImage(clip.assetId);
    if (image) drawMedia(ctx, image, clip, project);
  } else if (clip.kind === 'video' && clip.assetId) {
    if (options.skipVideo) {
      ctx.restore();
      return;
    }
    const video = mediaRuntime.getVideo(clip.assetId);
    if (video) {
      await prepareVideo(video, sourceTimeAt(clip, time), options.exactVideoSeek ?? false);
      if (video.readyState >= 2) {
        drawMedia(ctx, video, clip, project);
      } else {
        const poster = mediaRuntime.getPoster(clip.assetId);
        if (poster) drawMedia(ctx, poster, clip, project);
      }
    } else {
      const poster = mediaRuntime.getPoster(clip.assetId);
      if (poster) drawMedia(ctx, poster, clip, project);
    }
  }

  ctx.restore();
}

function drawText(ctx: Canvas2D, clip: TimelineClip, project: ProjectSettings): void {
  const text = clip.text;
  if (!text) return;
  ctx.font = `${text.bold ? '700' : '500'} ${text.fontSize}px ${text.fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = text.color;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
  ctx.shadowBlur = text.fontSize / 7;

  const lines = text.content.split('\n');
  const lineHeight = text.fontSize * 1.18;
  const width = Math.min(project.width * 0.86, Math.max(...lines.map((line) => ctx.measureText(line).width)) + 36);
  const height = lines.length * lineHeight + 18;

  if (text.background) {
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    roundRect(ctx, -width / 2, -height / 2, width, height, 14);
    ctx.fill();
    ctx.fillStyle = text.color;
    ctx.shadowBlur = text.fontSize / 8;
  }

  const startY = -((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, index) => ctx.fillText(line, 0, startY + index * lineHeight));
}

function drawMedia(ctx: Canvas2D, source: CanvasImageSource, clip: TimelineClip, project: ProjectSettings): void {
  const { width, height } = sourceSize(source);
  if (width <= 0 || height <= 0) return;
  const fit = clip.transform.fit === 'cover'
    ? Math.max(project.width / width, project.height / height)
    : Math.min(project.width / width, project.height / height);
  const drawWidth = width * fit;
  const drawHeight = height * fit;
  ctx.drawImage(source, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
}

async function prepareVideo(
  video: HTMLVideoElement,
  sourceTime: number,
  exact: boolean,
): Promise<void> {
  if (exact) {
    video.pause();
    await seekMedia(video, sourceTime).catch(() => undefined);
  }
}

function sourceSize(source: CanvasImageSource): { width: number; height: number } {
  if (source instanceof HTMLVideoElement) {
    return { width: source.videoWidth, height: source.videoHeight };
  }
  if (source instanceof HTMLImageElement) {
    return { width: source.naturalWidth, height: source.naturalHeight };
  }
  return {
    width: 'width' in source && typeof source.width === 'number' ? source.width : 0,
    height: 'height' in source && typeof source.height === 'number' ? source.height : 0,
  };
}

function roundRect(ctx: Canvas2D, x: number, y: number, width: number, height: number, radius: number): void {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}
