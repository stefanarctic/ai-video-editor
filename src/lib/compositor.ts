import type { Clip, ProjectSettings, Track } from '../types';
import { clipEnd, sourceTimeAt } from '../types';
import { mediaEngine } from './mediaEngine';

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * Draws the composite of all visible tracks at time `t` onto a 2D context.
 * Tracks are rendered bottom-up so that tracks[0] ends up on top,
 * matching the visual stacking order of the timeline UI.
 */
export async function renderCompositeFrame(
  ctx: Ctx2D,
  tracks: Track[],
  t: number,
  project: ProjectSettings,
): Promise<void> {
  const { width: W, height: H } = project;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  const videoTracks = tracks.filter((tr) => tr.kind === 'video' && !tr.hidden);

  for (let i = videoTracks.length - 1; i >= 0; i--) {
    for (const clip of videoTracks[i].clips) {
      if (t < clip.start || t >= clipEnd(clip)) continue;
      await drawClip(ctx, clip, t, W, H);
    }
  }
}

/** Intrinsic pixel size of a decoded frame source. */
function frameSize(frame: CanvasImageSource): { w: number; h: number } {
  const f = frame as { width?: number; height?: number; videoWidth?: number; videoHeight?: number; naturalWidth?: number; naturalHeight?: number };
  const w = f.videoWidth || f.naturalWidth || f.width || 0;
  const h = f.videoHeight || f.naturalHeight || f.height || 0;
  return { w: typeof w === 'number' ? w : 0, h: typeof h === 'number' ? h : 0 };
}

async function drawClip(ctx: Ctx2D, clip: Clip, t: number, W: number, H: number): Promise<void> {
  ctx.save();
  ctx.globalAlpha = clip.opacity;

  const { x, y, scale, rotation } = clip.transform;
  ctx.translate(W / 2 + x, H / 2 + y);
  if (rotation !== 0) ctx.rotate((rotation * Math.PI) / 180);
  if (scale !== 1) ctx.scale(scale, scale);

  if (clip.kind === 'text' && clip.text) {
    const style = clip.text;
    ctx.font = `${style.bold ? '700' : '400'} ${style.fontSize}px ${style.fontFamily}`;
    ctx.fillStyle = style.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = style.fontSize / 8;
    const lines = style.content.split('\n');
    const lineHeight = style.fontSize * 1.2;
    const startY = -((lines.length - 1) * lineHeight) / 2;
    lines.forEach((line, idx) => {
      ctx.fillText(line, 0, startY + idx * lineHeight);
    });
  } else if (clip.assetId) {
    const asset = mediaEngine.getAsset(clip.assetId);
    const frame = await mediaEngine.getFrame(clip.assetId, sourceTimeAt(clip, t));
    if (frame) {
      // Use the decoded frame's own dimensions; asset metadata can be 0 for
      // some containers, which would make the fit NaN and break drawImage.
      const size = frameSize(frame);
      const srcW = size.w || asset?.width || W;
      const srcH = size.h || asset?.height || H;
      if (srcW > 0 && srcH > 0) {
        // "Contain" fit into the project frame
        const fit = Math.min(W / srcW, H / srcH);
        const dw = srcW * fit;
        const dh = srcH * fit;
        ctx.drawImage(frame, -dw / 2, -dh / 2, dw, dh);
      }
    }
  }

  ctx.restore();
}
