import { useEffect, useRef } from 'react';
import { usePlaybackStore } from '../stores/playbackStore';
import { useTimelineStore } from '../stores/timelineStore';
import { useProjectStore } from '../stores/projectStore';
import { renderCompositeFrame } from '../lib/compositor';
import { audioPlayer } from '../lib/audioPlayer';
import { formatTime } from '../lib/util';

// There is a single preview canvas, so the frame-render serialization
// (latest request wins while a decode is in flight) lives at module scope.
let renderBusy = false;
let pendingTime: number | null = null;

async function renderFrame(canvas: HTMLCanvasElement | null, t: number): Promise<void> {
  if (renderBusy) {
    pendingTime = t;
    return;
  }
  renderBusy = true;
  try {
    const ctx = canvas?.getContext('2d');
    if (ctx) {
      await renderCompositeFrame(
        ctx,
        useTimelineStore.getState().tracks,
        t,
        useProjectStore.getState(),
      );
    }
  } finally {
    renderBusy = false;
    if (pendingTime !== null) {
      const next = pendingTime;
      pendingTime = null;
      void renderFrame(canvas, next);
    }
  }
}

export default function PreviewPanel() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const width = useProjectStore((s) => s.width);
  const height = useProjectStore((s) => s.height);
  const playing = usePlaybackStore((s) => s.playing);
  const currentTime = usePlaybackStore((s) => s.currentTime);
  const setPlaying = usePlaybackStore((s) => s.setPlaying);
  const setCurrentTime = usePlaybackStore((s) => s.setCurrentTime);
  const tracks = useTimelineStore((s) => s.tracks);
  const fps = useProjectStore((s) => s.fps);

  // Re-render once the canvas element is mounted (covers first paint with clips already on timeline)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (!playing) void renderFrame(canvasRef.current, currentTime);
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only bootstrap render
  }, []);

  // Paused: re-render whenever time, tracks, or resolution change
  useEffect(() => {
    if (!playing) void renderFrame(canvasRef.current, currentTime);
  }, [currentTime, tracks, width, height, playing]);

  // Playing: drive the clock, render loop, and audio
  useEffect(() => {
    if (!playing) return;

    let cancelled = false;
    const t0 = usePlaybackStore.getState().currentTime;
    const total = useTimelineStore.getState().totalDuration();
    if (total <= 0 || t0 >= total - 0.01) {
      setPlaying(false);
      return;
    }
    const wall0 = performance.now();
    void audioPlayer.start(useTimelineStore.getState().tracks, t0);

    const tick = () => {
      if (cancelled) return;
      const t = t0 + (performance.now() - wall0) / 1000;
      if (t >= total) {
        setCurrentTime(total);
        setPlaying(false);
        return;
      }
      setCurrentTime(t);
      void renderFrame(canvasRef.current, t);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      audioPlayer.stop();
    };
  }, [playing, setCurrentTime, setPlaying]);

  const totalDuration = useTimelineStore((s) => {
    let max = 0;
    for (const t of s.tracks) for (const c of t.clips) max = Math.max(max, c.start + c.duration);
    return max;
  });

  return (
    <section className="preview-panel">
      <div className="preview-stage">
        <canvas ref={canvasRef} className="preview-canvas" width={width} height={height} />
      </div>
      <div className="transport">
        <button className="icon-btn" onClick={() => setCurrentTime(0)} title="Go to start (Home)">
          ⏮
        </button>
        <button
          className="icon-btn"
          onClick={() => { setPlaying(false); setCurrentTime(currentTime - 1 / fps); }}
          title="Previous frame"
        >
          ◀
        </button>
        <button className="primary" onClick={() => setPlaying(!playing)} title="Play/Pause (Space)">
          {playing ? '⏸ Pause' : '▶ Play'}
        </button>
        <button
          className="icon-btn"
          onClick={() => { setPlaying(false); setCurrentTime(currentTime + 1 / fps); }}
          title="Next frame"
        >
          ▶
        </button>
        <span className="time">
          <span className="current">{formatTime(currentTime)}</span>
          <span> / {formatTime(totalDuration)}</span>
        </span>
      </div>
    </section>
  );
}
