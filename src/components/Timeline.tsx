import { useEffect, useRef, useState } from 'react';
import type { DragEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useTimelineStore } from '../stores/timelineStore';
import { usePlaybackStore } from '../stores/playbackStore';
import { useMediaStore } from '../stores/mediaStore';
import { clamp, formatTime } from '../lib/util';
import type { Clip, Track } from '../types';
import { clipEnd } from '../types';
import { ASSET_DRAG_TYPE } from './MediaPanel';

const HEADER_W = 132;
const MIN_PPS = 8;
const MAX_PPS = 500;
const SNAP_PX = 8;

type DragMode = 'move' | 'trim-start' | 'trim-end';

interface DragState {
  mode: DragMode;
  clipId: string;
  startX: number;
  origStart: number;
  origEnd: number;
  trackKind: Track['kind'];
}

export default function Timeline() {
  const tracks = useTimelineStore((s) => s.tracks);
  const selectedClipId = useTimelineStore((s) => s.selectedClipId);
  const currentTime = usePlaybackStore((s) => s.currentTime);
  const [pps, setPps] = useState(60);
  const scrollRef = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);

  const duration = useTimelineStore((s) => {
    let max = 0;
    for (const t of s.tracks) for (const c of t.clips) max = Math.max(max, c.start + c.duration);
    return max;
  });

  const innerWidth = HEADER_W + Math.max(duration + 30, 60) * pps;

  // Ctrl+wheel zoom (native listener so preventDefault works)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setPps((p) => clamp(p * (e.deltaY < 0 ? 1.15 : 1 / 1.15), MIN_PPS, MAX_PPS));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const timeFromClientX = (clientX: number): number => {
    const el = scrollRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return Math.max(0, (clientX - rect.left + el.scrollLeft - HEADER_W) / pps);
  };

  const snapTime = (t: number, excludeClipId: string | null): number => {
    const threshold = SNAP_PX / pps;
    const candidates: number[] = [0, usePlaybackStore.getState().currentTime];
    for (const track of useTimelineStore.getState().tracks) {
      for (const c of track.clips) {
        if (c.id === excludeClipId) continue;
        candidates.push(c.start, clipEnd(c));
      }
    }
    let best = t;
    let bestDist = threshold;
    for (const cand of candidates) {
      const d = Math.abs(cand - t);
      if (d < bestDist) { best = cand; bestDist = d; }
    }
    return best;
  };

  // ---- Clip dragging (move / trim) ----

  const onClipPointerDown = (
    e: ReactPointerEvent,
    clip: Clip,
    track: Track,
    mode: DragMode,
  ) => {
    e.stopPropagation();
    const tl = useTimelineStore.getState();
    tl.selectClip(clip.id);
    tl.commit();
    drag.current = {
      mode,
      clipId: clip.id,
      startX: e.clientX,
      origStart: clip.start,
      origEnd: clipEnd(clip),
      trackKind: track.kind,
    };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const tl = useTimelineStore.getState();
    const dt = (e.clientX - d.startX) / pps;

    if (d.mode === 'move') {
      const newStart = snapTime(Math.max(0, d.origStart + dt), d.clipId);
      // Detect the lane under the pointer for cross-track moves
      let targetTrackId: string | undefined;
      const lanes = scrollRef.current?.querySelectorAll<HTMLElement>('[data-track-id]') ?? [];
      for (const lane of lanes) {
        const rect = lane.getBoundingClientRect();
        if (e.clientY >= rect.top && e.clientY <= rect.bottom) {
          const track = tl.tracks.find((t) => t.id === lane.dataset.trackId);
          if (track && track.kind === d.trackKind) targetTrackId = track.id;
          break;
        }
      }
      tl.moveClip(d.clipId, newStart, targetTrackId);
    } else if (d.mode === 'trim-start') {
      tl.trimClip(d.clipId, 'start', snapTime(d.origStart + dt, d.clipId));
    } else {
      tl.trimClip(d.clipId, 'end', snapTime(d.origEnd + dt, d.clipId));
    }
  };

  const onPointerUp = () => {
    drag.current = null;
  };

  // ---- Ruler seeking ----

  const seeking = useRef(false);
  const onRulerPointerDown = (e: ReactPointerEvent) => {
    seeking.current = true;
    usePlaybackStore.getState().setPlaying(false);
    usePlaybackStore.getState().setCurrentTime(timeFromClientX(e.clientX));
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onRulerPointerMove = (e: ReactPointerEvent) => {
    if (seeking.current) usePlaybackStore.getState().setCurrentTime(timeFromClientX(e.clientX));
  };
  const onRulerPointerUp = () => {
    seeking.current = false;
  };

  // ---- Drop from media panel ----

  const [dropTrackId, setDropTrackId] = useState<string | null>(null);
  const onLaneDrop = (e: DragEvent, track: Track) => {
    e.preventDefault();
    setDropTrackId(null);
    const assetId = e.dataTransfer.getData(ASSET_DRAG_TYPE);
    const asset = useMediaStore.getState().assets.find((a) => a.id === assetId);
    if (!asset) return;
    useTimelineStore.getState().addClipFromAsset(asset, track.id, timeFromClientX(e.clientX));
  };

  const tl = useTimelineStore.getState();
  const pb = usePlaybackStore.getState();

  return (
    <section className="timeline-panel">
      <div className="timeline-toolbar">
        <button onClick={() => tl.addTrack('video')}>+ Video track</button>
        <button onClick={() => tl.addTrack('audio')}>+ Audio track</button>
        <button onClick={() => tl.addTextClip(pb.currentTime)}>+ Text</button>
        <button
          onClick={() => selectedClipId && tl.splitClipAt(selectedClipId, pb.currentTime)}
          disabled={!selectedClipId}
          title="Split selected clip at playhead (S)"
        >
          ✂ Split
        </button>
        <button
          onClick={() => selectedClipId && tl.deleteClip(selectedClipId)}
          disabled={!selectedClipId}
          title="Delete selected clip (Del)"
        >
          🗑 Delete
        </button>
        <div className="spacer" />
        <span style={{ color: 'var(--text-faint)', fontSize: 11 }}>
          {formatTime(duration)} · Ctrl+scroll to zoom
        </span>
        <button className="icon-btn" onClick={() => setPps((p) => clamp(p / 1.4, MIN_PPS, MAX_PPS))}>−</button>
        <button className="icon-btn" onClick={() => setPps((p) => clamp(p * 1.4, MIN_PPS, MAX_PPS))}>+</button>
      </div>

      <div
        className="timeline-scroll"
        ref={scrollRef}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerDown={(e) => {
          // Click on empty lane area: deselect and seek
          if ((e.target as HTMLElement).classList.contains('track-lane')) {
            tl.selectClip(null);
            pb.setCurrentTime(timeFromClientX(e.clientX));
          }
        }}
      >
        <div className="timeline-inner" style={{ width: innerWidth }}>
          <TimeRuler
            pps={pps}
            width={innerWidth}
            onPointerDown={onRulerPointerDown}
            onPointerMove={onRulerPointerMove}
            onPointerUp={onRulerPointerUp}
          />

          {tracks.map((track) => (
            <div key={track.id} className={`track-row ${track.kind}`}>
              <TrackHeader track={track} />
              <div
                className={`track-lane ${dropTrackId === track.id ? 'drop-target' : ''}`}
                data-track-id={track.id}
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes(ASSET_DRAG_TYPE)) {
                    e.preventDefault();
                    setDropTrackId(track.id);
                  }
                }}
                onDragLeave={() => setDropTrackId((id) => (id === track.id ? null : id))}
                onDrop={(e) => onLaneDrop(e, track)}
              >
                {track.clips.map((clip) => (
                  <ClipView
                    key={clip.id}
                    clip={clip}
                    track={track}
                    pps={pps}
                    selected={clip.id === selectedClipId}
                    onPointerDown={onClipPointerDown}
                  />
                ))}
              </div>
            </div>
          ))}

          <div className="playhead" style={{ left: HEADER_W + currentTime * pps }} />
        </div>
      </div>
    </section>
  );
}

function TrackHeader({ track }: { track: Track }) {
  const toggleMuted = useTimelineStore((s) => s.toggleTrackMuted);
  const toggleHidden = useTimelineStore((s) => s.toggleTrackHidden);
  const removeTrack = useTimelineStore((s) => s.removeTrack);

  return (
    <div className="track-header">
      <span className="track-name">{track.name}</span>
      <div className="track-controls">
        {track.kind === 'video' && (
          <button
            className={track.hidden ? 'on' : ''}
            onClick={() => toggleHidden(track.id)}
            title="Hide track in preview"
          >
            👁
          </button>
        )}
        <button
          className={track.muted ? 'on' : ''}
          onClick={() => toggleMuted(track.id)}
          title="Mute track audio"
        >
          M
        </button>
        <button onClick={() => removeTrack(track.id)} title="Delete track">✕</button>
      </div>
    </div>
  );
}

interface ClipViewProps {
  clip: Clip;
  track: Track;
  pps: number;
  selected: boolean;
  onPointerDown: (e: ReactPointerEvent, clip: Clip, track: Track, mode: DragMode) => void;
}

function ClipView({ clip, track, pps, selected, onPointerDown }: ClipViewProps) {
  return (
    <div
      className={`clip kind-${clip.kind} ${selected ? 'selected' : ''}`}
      style={{ left: clip.start * pps, width: Math.max(4, clip.duration * pps) }}
      onPointerDown={(e) => onPointerDown(e, clip, track, 'move')}
    >
      <div
        className="clip-handle left"
        onPointerDown={(e) => onPointerDown(e, clip, track, 'trim-start')}
      />
      <span className="clip-label">
        {clip.kind === 'text' && clip.text ? clip.text.content : clip.name}
      </span>
      <div
        className="clip-handle right"
        onPointerDown={(e) => onPointerDown(e, clip, track, 'trim-end')}
      />
    </div>
  );
}

interface TimeRulerProps {
  pps: number;
  width: number;
  onPointerDown: (e: ReactPointerEvent) => void;
  onPointerMove: (e: ReactPointerEvent) => void;
  onPointerUp: (e: ReactPointerEvent) => void;
}

function TimeRuler({ pps, width, onPointerDown, onPointerMove, onPointerUp }: TimeRulerProps) {
  const steps = [0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60, 120];
  const step = steps.find((s) => s * pps >= 70) ?? 300;
  const minor = step / 5;
  const seconds = (width - HEADER_W) / pps;

  const ticks = [];
  for (let t = 0; t <= seconds; t += minor) {
    // Avoid floating point drift in the modulo test
    const isMajor = Math.abs(t / step - Math.round(t / step)) < 1e-6;
    ticks.push(
      <span
        key={t.toFixed(3)}
        className={`ruler-tick ${isMajor ? 'major' : ''}`}
        style={{ left: HEADER_W + t * pps }}
      />,
    );
    if (isMajor) {
      ticks.push(
        <span key={`l${t.toFixed(3)}`} className="ruler-label" style={{ left: HEADER_W + t * pps }}>
          {formatTime(t)}
        </span>,
      );
    }
  }

  return (
    <div
      className="time-ruler"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {ticks}
    </div>
  );
}
