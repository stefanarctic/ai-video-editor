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
  const lastClockTime = useRef(0);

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

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (!activeVideo || !activeVideoAsset) {
      video.pause();
      video.removeAttribute('src');
      video.load();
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

    const targetTime = sourceTimeAt(activeVideo, currentTime);
    if (Number.isFinite(targetTime) && Math.abs(video.currentTime - targetTime) > 0.08) {
      video.currentTime = Math.max(0, targetTime);
    }
  }, [activeVideo, activeVideoAsset, currentTime]);

  useEffect(() => {
    const video = videoRef.current;
    const rangeSlider = rangeRef.current;
    if (!video || !rangeSlider) return;

    let raf = 0;

    const setSliderBounds = () => {
      rangeSlider.min = '0';
      rangeSlider.max = String(duration || video.duration || 0);
      rangeSlider.step = 'any';
      rangeSlider.value = String(currentTime || 0);
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        video.width = video.videoWidth;
        video.height = video.videoHeight;
      }
    };

    const timelineTimeFromVideo = () => {
      const clip = findActiveVideoClip(tracks, currentTime);
      if (!clip) return video.currentTime;
      return clip.start + Math.max(0, video.currentTime - clip.inPoint) / clip.speed;
    };

    const updateSliderFromVideo = () => {
      if (!isDragging.current) {
        const time = timelineTimeFromVideo();
        rangeSlider.value = String(time);
        if (Math.abs(lastClockTime.current - time) > 0.03) {
          lastClockTime.current = time;
          setClockTime(time);
        }
        if (duration > 0 && time >= duration) {
          video.pause();
          setPlaying(false);
        }
      }
      raf = window.requestAnimationFrame(updateSliderFromVideo);
    };

    const syncVideoToTimeline = () => {
      const clip = findActiveVideoClip(tracks, currentTime);
      if (clip && video.paused) {
        video.currentTime = sourceTimeAt(clip, currentTime);
      }
    };

    const onLoadedMetadata = () => {
      syncVideoToTimeline();
      setSliderBounds();
    };

    const onCanPlay = () => {
      syncVideoToTimeline();
    };

    const onVideoClick = () => {
      if (video.paused) {
        void video.play();
        setPlaying(true);
      } else {
        video.pause();
        setPlaying(false);
      }
    };

    const onPointerDown = () => {
      isDragging.current = true;
    };

    const onInput = () => {
      const time = parseFloat(rangeSlider.value);
      if (!Number.isNaN(time)) {
        lastClockTime.current = time;
        seek(time);
        const clip = findActiveVideoClip(tracks, time);
        if (clip) {
          video.currentTime = sourceTimeAt(clip, time);
        }
      }
    };

    const onPointerUp = () => {
      isDragging.current = false;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;
      if (event.code === 'Space') {
        event.preventDefault();
        if (video.paused) {
          void video.play();
          setPlaying(true);
        } else {
          video.pause();
          setPlaying(false);
        }
      }
    };

    video.addEventListener('loadedmetadata', onLoadedMetadata);
    video.addEventListener('canplay', onCanPlay);
    video.addEventListener('click', onVideoClick);
    rangeSlider.addEventListener('pointerdown', onPointerDown);
    rangeSlider.addEventListener('input', onInput);
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('keydown', onKeyDown);

    setSliderBounds();
    raf = window.requestAnimationFrame(updateSliderFromVideo);

    return () => {
      window.cancelAnimationFrame(raf);
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('click', onVideoClick);
      rangeSlider.removeEventListener('pointerdown', onPointerDown);
      rangeSlider.removeEventListener('input', onInput);
      document.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [currentTime, duration, seek, setClockTime, setPlaying, tracks]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (playing && activeVideoAsset) {
      void video.play();
    } else {
      video.pause();
    }
  }, [activeVideoAsset, playing]);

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
          {!activeVideoAsset && <div className="preview-empty">Add a video clip to the timeline.</div>}
        </div>
      </div>
      <div className="transport">
        <button onClick={() => seek(0)}>Start</button>
        <button className="primary" onClick={() => setPlaying(!playing)}>
          {playing ? 'Pause' : 'Play'}
        </button>
        <button onClick={() => seek(Math.max(0, currentTime - 1))}>-1s</button>
        <button onClick={() => seek(currentTime + 1)}>+1s</button>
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
