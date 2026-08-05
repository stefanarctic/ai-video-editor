import { useEffect, useRef } from 'react';
import type { ProjectSettings, Track } from '../types';
import { timelineAudio } from '../lib/media/audioPlayback';
import { renderTimelineFrame } from '../lib/media/compositor';
import { mediaRuntime } from '../lib/media/mediaRuntime';
import { formatTime } from '../lib/util';
import { usePlaybackStore } from '../stores/playbackStore';
import { useProjectStore } from '../stores/projectStore';
import { useTimelineStore } from '../stores/timelineStore';

export default function PreviewPanel() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rangeRef = useRef<HTMLInputElement>(null);
  const isDragging = useRef(false);
  const lastTickRef = useRef<number | null>(null);
  const renderTokenRef = useRef(0);
  const tracksRef = useRef<Track[]>([]);
  const projectRef = useRef<ProjectSettings | null>(null);

  const currentTime = usePlaybackStore((state) => state.currentTime);
  const playing = usePlaybackStore((state) => state.playing);
  const setPlaying = usePlaybackStore((state) => state.setPlaying);
  const seek = usePlaybackStore((state) => state.seek);
  const setClockTime = usePlaybackStore((state) => state.setClockTime);
  const tracks = useTimelineStore((state) => state.tracks);
  const duration = useTimelineStore((state) => state.totalDuration());
  const project = useProjectStore();

  tracksRef.current = tracks;
  projectRef.current = project;

  const hasVisualContent = tracks.some((track) =>
    track.kind === 'video' &&
    !track.hidden &&
    track.clips.some((clip) => clip.kind === 'video' || clip.kind === 'image' || clip.kind === 'text'),
  );

  const paintPreview = (time: number, shouldPlay: boolean) => {
    const canvas = canvasRef.current;
    const activeProject = projectRef.current;
    const activeTracks = tracksRef.current;
    if (!canvas || !activeProject) return;

    if (canvas.width !== activeProject.width || canvas.height !== activeProject.height) {
      canvas.width = activeProject.width;
      canvas.height = activeProject.height;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const token = ++renderTokenRef.current;

    if (shouldPlay) {
      // While playing, let the video elements advance and blit the current frame.
      mediaRuntime.syncPreviewVideos(activeTracks, time, true);
      void renderTimelineFrame(ctx, activeTracks, time, activeProject, { exactVideoSeek: false });
      return;
    }

    // While paused/scrubbing, wait for each video to seek to the source time
    // before painting — otherwise we keep showing the poster/thumbnail frame.
    mediaRuntime.pauseAllVideos();
    void renderTimelineFrame(ctx, activeTracks, time, activeProject, {
      exactVideoSeek: true,
      shouldAbort: () => token !== renderTokenRef.current,
    });
  };

  useEffect(() => {
    if (playing) return;
    paintPreview(currentTime, false);
  }, [currentTime, tracks, project.width, project.height, playing]);

  useEffect(() => {
    if (!playing) {
      timelineAudio.stop();
      return;
    }
    void timelineAudio.play(tracksRef.current, usePlaybackStore.getState().currentTime);
    return () => {
      timelineAudio.stop();
    };
  }, [playing]);

  // Keep Web Audio gains in sync when mute (or track list) changes mid-playback.
  useEffect(() => {
    if (!playing) return;
    timelineAudio.applyMuteState(tracks);
  }, [tracks, playing]);

  useEffect(() => {
    if (!playing) {
      lastTickRef.current = null;
      mediaRuntime.pauseAllVideos();
      paintPreview(usePlaybackStore.getState().currentTime, false);
      return;
    }

    let raf = 0;
    const tick = (now: number) => {
      if (lastTickRef.current == null) {
        lastTickRef.current = now;
      } else {
        const dt = (now - lastTickRef.current) / 1000;
        lastTickRef.current = now;
        const prev = usePlaybackStore.getState().currentTime;
        const next = duration > 0 ? Math.min(duration, prev + dt) : prev + dt;
        setClockTime(next);
        if (rangeRef.current && !isDragging.current) {
          rangeRef.current.value = String(next);
        }
        paintPreview(next, true);
        if (duration > 0 && next >= duration) {
          setPlaying(false);
          return;
        }
      }
      raf = window.requestAnimationFrame(tick);
    };

    raf = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(raf);
      lastTickRef.current = null;
      mediaRuntime.pauseAllVideos();
    };
  }, [duration, playing, setClockTime, setPlaying]);

  useEffect(() => {
    const rangeSlider = rangeRef.current;
    const canvas = canvasRef.current;
    if (!rangeSlider || !canvas) return;

    const setSliderBounds = () => {
      rangeSlider.min = '0';
      rangeSlider.max = String(duration || 0);
      rangeSlider.step = 'any';
      if (!isDragging.current) {
        rangeSlider.value = String(usePlaybackStore.getState().currentTime || 0);
      }
    };

    const onCanvasClick = () => {
      setPlaying(!usePlaybackStore.getState().playing);
    };

    const onPointerDown = () => {
      isDragging.current = true;
    };

    const onInput = () => {
      const time = parseFloat(rangeSlider.value);
      if (Number.isNaN(time)) return;
      seek(time);
      const wasPlaying = usePlaybackStore.getState().playing;
      paintPreview(time, wasPlaying);
      if (wasPlaying) {
        timelineAudio.stop();
        void timelineAudio.play(tracksRef.current, time);
      }
    };

    const onPointerUp = () => {
      isDragging.current = false;
    };

    canvas.addEventListener('click', onCanvasClick);
    rangeSlider.addEventListener('pointerdown', onPointerDown);
    rangeSlider.addEventListener('input', onInput);
    document.addEventListener('pointerup', onPointerUp);
    setSliderBounds();

    return () => {
      canvas.removeEventListener('click', onCanvasClick);
      rangeSlider.removeEventListener('pointerdown', onPointerDown);
      rangeSlider.removeEventListener('input', onInput);
      document.removeEventListener('pointerup', onPointerUp);
    };
  }, [duration, seek, setPlaying]);

  useEffect(() => {
    if (playing || !rangeRef.current || isDragging.current) return;
    rangeRef.current.value = String(currentTime);
  }, [currentTime, playing]);

  return (
    <section className="preview-panel">
      <div className="preview-stage">
        <div className="preview-frame" style={{ aspectRatio: `${project.width} / ${project.height}` }}>
          <canvas
            ref={canvasRef}
            className={`preview-canvas ${hasVisualContent ? 'visible' : ''}`}
            width={project.width}
            height={project.height}
          />
          {!hasVisualContent && <div className="preview-empty" aria-hidden="true" />}
        </div>
      </div>
      <div className="transport">
        <button
          className="play-toggle"
          onClick={() => setPlaying(!playing)}
          aria-label={playing ? 'Pause' : 'Play'}
          title={playing ? 'Pause' : 'Play'}
        >
          {playing ? (
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <rect x="3" y="2" width="3.5" height="12" rx="0.5" fill="currentColor" />
              <rect x="9.5" y="2" width="3.5" height="12" rx="0.5" fill="currentColor" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4 2.5v11l9.5-5.5L4 2.5z" fill="currentColor" />
            </svg>
          )}
        </button>
        <input
          ref={rangeRef}
          className="preview-range"
          type="range"
          min={0}
          max={duration || 0}
          step="any"
          defaultValue={0}
        />
        <span>{formatTime(currentTime)} / {formatTime(duration)}</span>
      </div>
    </section>
  );
}
