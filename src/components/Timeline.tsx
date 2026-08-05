import { useEffect, useRef, useState } from 'react';
import type { DragEvent, PointerEvent as ReactPointerEvent } from 'react';
import type { TimelineClip, Track } from '../types';
import { clipEnd } from '../types';
import { ASSET_DRAG_TYPE } from './MediaPanel';
import { useMediaStore } from '../stores/mediaStore';
import { usePlaybackStore } from '../stores/playbackStore';
import { useTimelineStore } from '../stores/timelineStore';
import { clamp, formatTime } from '../lib/util';

const HEADER_WIDTH = 132;
const MIN_PPS = 12;
const MAX_PPS = 180;
const DEFAULT_PPS = 16;
const SNAP_PX = 8;

type DragMode = 'move' | 'trim-start' | 'trim-end';

interface DragState {
  mode: DragMode;
  clipId: string;
  startX: number;
  originalStart: number;
  originalEnd: number;
  trackKind: Track['kind'];
}

export default function Timeline() {
  const tracks = useTimelineStore((state) => state.tracks);
  const selectedClipId = useTimelineStore((state) => state.selectedClipId);
  const duration = useTimelineStore((state) => state.totalDuration());
  const currentTime = usePlaybackStore((state) => state.currentTime);
  const [pps, setPps] = useState(DEFAULT_PPS);
  const [dropTrackId, setDropTrackId] = useState<string | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [scrollLeft, setScrollLeft] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const ppsRef = useRef(DEFAULT_PPS);
  const dragRef = useRef<DragState | null>(null);
  const scrubbingRef = useRef(false);
  const innerWidth = HEADER_WIDTH + Math.max(60, duration + 20) * pps;
  const playheadLeft = HEADER_WIDTH + currentTime * pps - scrollLeft;
  ppsRef.current = pps;

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;

    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;

      event.preventDefault();
      event.stopPropagation();

      const rect = element.getBoundingClientRect();
      const cursorX = event.clientX - rect.left;
      const currentPps = ppsRef.current;
      const timeAtCursor = Math.max(0, (cursorX + element.scrollLeft - HEADER_WIDTH) / currentPps);
      const nextPps = clamp(currentPps * (event.deltaY < 0 ? 1.12 : 1 / 1.12), MIN_PPS, MAX_PPS);

      ppsRef.current = nextPps;
      setPps(nextPps);
      requestAnimationFrame(() => {
        element.scrollLeft = Math.max(0, HEADER_WIDTH + timeAtCursor * nextPps - cursorX);
        setScrollLeft(element.scrollLeft);
      });
    };

    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  const timeFromClientX = (clientX: number): number => {
    const element = scrollRef.current;
    if (!element) return 0;
    const rect = element.getBoundingClientRect();
    return Math.max(0, (clientX - rect.left + element.scrollLeft - HEADER_WIDTH) / pps);
  };

  const snapTime = (time: number, excludeClipId: string | null): number => {
    const threshold = SNAP_PX / pps;
    const candidates = [0, usePlaybackStore.getState().currentTime];
    for (const track of useTimelineStore.getState().tracks) {
      for (const clip of track.clips) {
        if (clip.id !== excludeClipId) candidates.push(clip.start, clipEnd(clip));
      }
    }
    let best = time;
    let bestDistance = threshold;
    for (const candidate of candidates) {
      const distance = Math.abs(candidate - time);
      if (distance < bestDistance) {
        best = candidate;
        bestDistance = distance;
      }
    }
    return best;
  };

  const beginClipDrag = (event: ReactPointerEvent, clip: TimelineClip, track: Track, mode: DragMode) => {
    event.stopPropagation();
    const timeline = useTimelineStore.getState();
    timeline.selectClip(clip.id);
    timeline.commit();
    dragRef.current = {
      mode,
      clipId: clip.id,
      startX: event.clientX,
      originalStart: clip.start,
      originalEnd: clipEnd(clip),
      trackKind: track.kind,
    };
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
  };

  const beginScrub = (event: ReactPointerEvent) => {
    scrubbingRef.current = true;
    setScrubbing(true);
    useTimelineStore.getState().selectClip(null);
    usePlaybackStore.getState().seek(timeFromClientX(event.clientX));
    scrollRef.current?.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent) => {
    if (scrubbingRef.current && !dragRef.current) {
      usePlaybackStore.getState().seek(timeFromClientX(event.clientX));
      return;
    }

    const drag = dragRef.current;
    if (!drag) return;
    const timeline = useTimelineStore.getState();
    const delta = (event.clientX - drag.startX) / pps;
    if (drag.mode === 'trim-start') {
      timeline.trimClip(drag.clipId, 'start', snapTime(drag.originalStart + delta, drag.clipId));
      return;
    }
    if (drag.mode === 'trim-end') {
      timeline.trimClip(drag.clipId, 'end', snapTime(drag.originalEnd + delta, drag.clipId));
      return;
    }

    let targetTrackId: string | undefined;
    const lanes = scrollRef.current?.querySelectorAll<HTMLElement>('[data-track-id]') ?? [];
    for (const lane of lanes) {
      const rect = lane.getBoundingClientRect();
      if (event.clientY >= rect.top && event.clientY <= rect.bottom) {
        const track = timeline.tracks.find((item) => item.id === lane.dataset.trackId);
        if (track?.kind === drag.trackKind) targetTrackId = track.id;
        break;
      }
    }
    timeline.moveClip(drag.clipId, snapTime(drag.originalStart + delta, drag.clipId), targetTrackId);
  };

  const endPointerInteraction = () => {
    dragRef.current = null;
    scrubbingRef.current = false;
    setScrubbing(false);
  };

  const onLaneDrop = (event: DragEvent<HTMLDivElement>, track: Track) => {
    event.preventDefault();
    setDropTrackId(null);
    const assetId = event.dataTransfer.getData(ASSET_DRAG_TYPE);
    const asset = useMediaStore.getState().assets.find((item) => item.id === assetId);
    if (asset) useTimelineStore.getState().addClipFromAsset(asset, track.id, timeFromClientX(event.clientX));
  };

  const timeline = useTimelineStore.getState();

  return (
    <section className="timeline-panel">
      <div className="timeline-toolbar">
        <button onClick={() => timeline.addTrack('video')}>+ Video track</button>
        <button onClick={() => timeline.addTrack('audio')}>+ Audio track</button>
        <button onClick={() => timeline.addTextClip(currentTime)}>+ Text</button>
        <button disabled={!selectedClipId} onClick={() => selectedClipId && timeline.splitClipAt(selectedClipId, currentTime)}>Split</button>
        <button disabled={!selectedClipId} onClick={() => selectedClipId && timeline.deleteClip(selectedClipId)}>Delete</button>
        <span className="toolbar-spacer" />
        <span className="muted">{formatTime(duration)} · Ctrl+scroll zoom</span>
        <button onClick={() => setPps((value) => clamp(value / 1.3, MIN_PPS, MAX_PPS))}>-</button>
        <button onClick={() => setPps((value) => clamp(value * 1.3, MIN_PPS, MAX_PPS))}>+</button>
      </div>

      <div className="timeline-scroll-shell">
        <div
          ref={scrollRef}
          className={`timeline-scroll${scrubbing ? ' scrubbing' : ''}`}
          onScroll={(event) => setScrollLeft(event.currentTarget.scrollLeft)}
          onPointerMove={onPointerMove}
          onPointerUp={endPointerInteraction}
          onPointerCancel={endPointerInteraction}
          onPointerDown={(event) => {
            if ((event.target as HTMLElement).classList.contains('track-lane')) {
              beginScrub(event);
            }
          }}
        >
          <div className="timeline-inner" style={{ width: innerWidth }}>
            <TimeRuler pps={pps} width={innerWidth} onScrubStart={beginScrub} />
            {tracks.map((track) => (
              <div key={track.id} className={`track-row ${track.kind}`}>
                <TrackHeader track={track} />
                <div
                  className={`track-lane ${dropTrackId === track.id ? 'drop-target' : ''}`}
                  data-track-id={track.id}
                  onDragOver={(event) => {
                    if (event.dataTransfer.types.includes(ASSET_DRAG_TYPE)) {
                      event.preventDefault();
                      setDropTrackId(track.id);
                    }
                  }}
                  onDragLeave={() => setDropTrackId((id) => (id === track.id ? null : id))}
                  onDrop={(event) => onLaneDrop(event, track)}
                >
                  {track.clips.map((clip) => (
                    <ClipBlock
                      key={clip.id}
                      clip={clip}
                      track={track}
                      pps={pps}
                      selected={clip.id === selectedClipId}
                      onPointerDown={beginClipDrag}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        {playheadLeft >= HEADER_WIDTH && (
          <div className="playhead" style={{ left: playheadLeft }} />
        )}
      </div>
    </section>
  );
}

function TimeRuler({ pps, width, onScrubStart }: { pps: number; width: number; onScrubStart: (event: ReactPointerEvent) => void }) {
  const marks: number[] = [];
  const seconds = Math.ceil((width - HEADER_WIDTH) / pps);
  const step = pps < 30 ? 5 : pps < 90 ? 2 : 1;
  for (let second = 0; second <= seconds; second += step) marks.push(second);

  return (
    <div
      className="time-ruler"
      onPointerDown={(event) => {
        event.stopPropagation();
        onScrubStart(event);
      }}
    >
      <div className="ruler-gutter" />
      {marks.map((second) => (
        <div key={second} className="ruler-mark" style={{ left: HEADER_WIDTH + second * pps }}>
          {formatTime(second)}
        </div>
      ))}
    </div>
  );
}

function TrackHeader({ track }: { track: Track }) {
  const toggleTrackMuted = useTimelineStore((state) => state.toggleTrackMuted);
  const toggleTrackHidden = useTimelineStore((state) => state.toggleTrackHidden);
  const removeTrack = useTimelineStore((state) => state.removeTrack);

  return (
    <div className="track-header">
      <strong>{track.name}</strong>
      <div className="track-controls">
        <button
          type="button"
          className={track.muted ? 'on' : undefined}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => toggleTrackMuted(track.id)}
        >
          {track.muted ? 'Unmute' : 'Mute'}
        </button>
        {track.kind === 'video' && (
          <button
            type="button"
            className={track.hidden ? 'on' : undefined}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => toggleTrackHidden(track.id)}
          >
            {track.hidden ? 'Show' : 'Hide'}
          </button>
        )}
        <button
          type="button"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => removeTrack(track.id)}
        >
          x
        </button>
      </div>
    </div>
  );
}

function ClipBlock({
  clip,
  track,
  pps,
  selected,
  onPointerDown,
}: {
  clip: TimelineClip;
  track: Track;
  pps: number;
  selected: boolean;
  onPointerDown: (event: ReactPointerEvent, clip: TimelineClip, track: Track, mode: DragMode) => void;
}) {
  return (
    <div
      className={`clip-block ${clip.kind} ${selected ? 'selected' : ''}`}
      style={{ left: clip.start * pps, width: Math.max(12, clip.duration * pps) }}
      onPointerDown={(event) => onPointerDown(event, clip, track, 'move')}
    >
      <div className="trim left" onPointerDown={(event) => onPointerDown(event, clip, track, 'trim-start')} />
      <span>{clip.name}</span>
      <small>{formatTime(clip.duration)}</small>
      <div className="trim right" onPointerDown={(event) => onPointerDown(event, clip, track, 'trim-end')} />
    </div>
  );
}
