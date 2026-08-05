import type { Track } from '../../types';
import { clipEnd } from '../../types';
import { mediaRuntime } from './mediaRuntime';

interface ScheduledNode {
  source: AudioBufferSourceNode;
  gain: GainNode;
  trackId: string;
  baseVolume: number;
}

class TimelineAudioScheduler {
  private context: AudioContext | null = null;
  private nodes: ScheduledNode[] = [];
  private playGeneration = 0;
  private latestTracks: Track[] = [];

  async play(tracks: Track[], timelineTime: number): Promise<void> {
    const generation = ++this.playGeneration;
    this.latestTracks = tracks;
    this.stopNodes();
    const context = this.getContext();
    await context.resume();
    if (generation !== this.playGeneration) return;

    const startAt = context.currentTime + 0.035;

    for (const track of tracks) {
      for (const clip of track.clips) {
        if (!clip.assetId || clip.volume <= 0 || timelineTime >= clipEnd(clip)) continue;
        const asset = mediaRuntime.getAsset(clip.assetId);
        if (!asset?.hasAudio) continue;
        const buffer = await mediaRuntime.getAudioBuffer(clip.assetId);
        if (generation !== this.playGeneration) return;
        if (!buffer) continue;

        const timelineOffset = Math.max(0, timelineTime - clip.start);
        const sourceOffset = clip.inPoint + timelineOffset * clip.speed;
        if (sourceOffset >= buffer.duration) continue;

        const remainingTimeline = clip.duration - timelineOffset;
        const remainingSource = (buffer.duration - sourceOffset) / Math.max(0.05, clip.speed);
        const playDuration = Math.min(remainingTimeline, remainingSource);
        if (playDuration <= 0) continue;

        const source = context.createBufferSource();
        const gain = context.createGain();
        source.buffer = buffer;
        source.playbackRate.value = clip.speed;
        const muted = this.isTrackMuted(track.id);
        gain.gain.value = muted ? 0 : clip.volume;
        source.connect(gain).connect(context.destination);

        const when = startAt + Math.max(0, clip.start - timelineTime);
        source.start(when, sourceOffset, playDuration * clip.speed);
        this.nodes.push({ source, gain, trackId: track.id, baseVolume: clip.volume });
      }
    }
  }

  /** Live-update gains when track mute flags change during playback. */
  applyMuteState(tracks: Track[]): void {
    this.latestTracks = tracks;
    if (!this.context || this.nodes.length === 0) return;

    const now = this.context.currentTime;
    for (const node of this.nodes) {
      const volume = this.isTrackMuted(node.trackId) ? 0 : node.baseVolume;
      node.gain.gain.cancelScheduledValues(now);
      node.gain.gain.setValueAtTime(volume, now);
    }
  }

  stop(): void {
    this.playGeneration += 1;
    this.stopNodes();
  }

  private isTrackMuted(trackId: string): boolean {
    return this.latestTracks.find((track) => track.id === trackId)?.muted ?? false;
  }

  private stopNodes(): void {
    for (const node of this.nodes) {
      try {
        node.source.stop();
      } catch {
        // A node may already have ended.
      }
      node.source.disconnect();
      node.gain.disconnect();
    }
    this.nodes = [];
  }

  private getContext(): AudioContext {
    this.context ??= new AudioContext();
    return this.context;
  }
}

export const timelineAudio = new TimelineAudioScheduler();
