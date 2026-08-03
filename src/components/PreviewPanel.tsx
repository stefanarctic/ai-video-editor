import { useEffect, useRef } from 'react';
import type { TimelineClip, Track } from '../types';
import { clipEnd, sourceTimeAt } from '../types';
import { mediaRuntime } from '../lib/media/mediaRuntime';
import { formatTime } from '../lib/util';
import { usePlaybackStore } from '../stores/playbackStore';
import { useProjectStore } from '../stores/projectStore';
import { useTimelineStore } from '../stores/timelineStore';

export default function PreviewPanel() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const rangeRef = useRef<HTMLInputElement>(null);
  const isDragging = useRef(false);
  const lastTickRef = useRef<number | null>(null);

  const currentTime = usePlaybackStore((state) => state.currentTime);
  const playing = usePlaybackStore((state) => state.playing);
  const setPlaying = usePlaybackStore((state) => state.setPlaying);
  const seek = usePlaybackStore((state) => state.seek);
  const setClockTime = usePlaybackStore((state) => state.setClockTime);
  const tracks = useTimelineStore((state) => state.tracks);
  const duration = useTimelineStore((state) => state.totalDuration());
  const project = useProjectStore();

  const activeVideo = findActiveVideoClip(tracks, currentTime);
  const activeVideoAsset = activeVideo?.assetId ? mediaRuntime.getAsset(activeVideo.assetId) : null;
  const hasTimelineVideo = tracks.some((track) =>
    track.kind === 'video' && track.clips.some((clip) => clip.kind === 'video' && clip.assetId),
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (!activeVideo || !activeVideoAsset) {
      video.pause();
      if (video.getAttribute('src')) {
        video.removeAttribute('src');
        video.removeAttribute('poster');
        video.load();
      }
      return;
    }

    if (video.src !== activeVideoAsset.objectUrl) {
      video.src = activeVideoAsset.objectUrl;
      video.poster = activeVideoAsset.thumbnailUrl ?? '';
      video.preload = 'auto';
      video.load();
    } else {
      video.poster = activeVideoAsset.thumbnailUrl ?? '';
    }

    video.playbackRate = activeVideo.speed;
    video.style.opacity = String(activeVideo.opacity);
    video.style.objectFit = 'contain';
    video.style.transform = 'none';
  }, [activeVideo, activeVideoAsset]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeVideo || !activeVideoAsset) return;

    const targetTime = sourceTimeAt(activeVideo, currentTime);
    if (Number.isFinite(targetTime) && Math.abs(video.currentTime - targetTime) > 0.08) {
      video.currentTime = Math.max(0, targetTime);
    }
  }, [activeVideo, activeVideoAsset, currentTime]);

  useEffect(() => {
    if (!playing) {
      lastTickRef.current = null;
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
    };
  }, [duration, playing, setClockTime, setPlaying]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (playing && activeVideoAsset) {
      void video.play().catch(() => undefined);
    } else {
      video.pause();
    }
  }, [activeVideoAsset, playing]);

  useEffect(() => {
    const video = videoRef.current;
    const rangeSlider = rangeRef.current;
    if (!video || !rangeSlider) return;

    const setSliderBounds = () => {
      rangeSlider.min = '0';
      rangeSlider.max = String(duration || 0);
      rangeSlider.step = 'any';
      if (!isDragging.current) {
        rangeSlider.value = String(usePlaybackStore.getState().currentTime || 0);
      }
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        video.width = video.videoWidth;
        video.height = video.videoHeight;
      }
    };

    const syncVideoToPlayhead = () => {
      const time = usePlaybackStore.getState().currentTime;
      const clip = findActiveVideoClip(useTimelineStore.getState().tracks, time);
      if (clip) video.currentTime = sourceTimeAt(clip, time);
    };

    const onLoadedMetadata = () => {
      syncVideoToPlayhead();
      setSliderBounds();
    };

    const onCanPlay = () => {
      if (video.paused) syncVideoToPlayhead();
    };

    const onVideoClick = () => {
      setPlaying(!usePlaybackStore.getState().playing);
    };

    const onPointerDown = () => {
      isDragging.current = true;
    };

    const onInput = () => {
      const time = parseFloat(rangeSlider.value);
      if (!Number.isNaN(time)) {
        seek(time);
        const clip = findActiveVideoClip(useTimelineStore.getState().tracks, time);
        if (clip) video.currentTime = sourceTimeAt(clip, time);
      }
    };

    const onPointerUp = () => {
      isDragging.current = false;
    };

    video.addEventListener('loadedmetadata', onLoadedMetadata);
    video.addEventListener('canplay', onCanPlay);
    video.addEventListener('click', onVideoClick);
    rangeSlider.addEventListener('pointerdown', onPointerDown);
    rangeSlider.addEventListener('input', onInput);
    document.addEventListener('pointerup', onPointerUp);

    setSliderBounds();

    return () => {
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('click', onVideoClick);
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
          <video
            ref={videoRef}
            className={`preview-video ${activeVideoAsset ? 'visible' : ''}`}
            preload="auto"
            poster={activeVideoAsset?.thumbnailUrl ?? undefined}
            playsInline
          />
          {!activeVideoAsset && !hasTimelineVideo && (
            <div className="preview-empty">Add a video clip to the timeline.</div>
          )}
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

function findActiveVideoClip(tracks: Track[], time: number): TimelineClip | null {
  for (const track of tracks) {
    if (track.kind !== 'video' || track.hidden) continue;
    const clip = track.clips.find((item) =>
      item.kind === 'video' && item.assetId && time >= item.start && time < clipEnd(item),
    );
    if (clip) return clip;
  }
  return null;
}
