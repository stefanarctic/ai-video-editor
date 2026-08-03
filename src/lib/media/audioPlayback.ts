import type { Track } from '../../types';
import { clipEnd } from '../../types';
import { mediaRuntime } from './mediaRuntime';

interface ScheduledNode {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

class TimelineAudioScheduler {
  private context: AudioContext | null = null;
  private nodes: ScheduledNode[] = [];

  async play(tracks: Track[], timelineTime: number): Promise<void> {
    this.stop();
    const context = this.getContext();
    await context.resume();
    const startAt = context.currentTime + 0.035;

    for (const track of tracks) {
      if (track.muted) continue;
      for (const clip of track.clips) {
        if (!clip.assetId || clip.volume <= 0 || timelineTime >= clipEnd(clip)) continue;
        const asset = mediaRuntime.getAsset(clip.assetId);
        if (!asset?.hasAudio) continue;
        const buffer = await mediaRuntime.getAudioBuffer(clip.assetId);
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
        gain.gain.value = clip.volume;
        source.connect(gain).connect(context.destination);

        const when = startAt + Math.max(0, clip.start - timelineTime);
        source.start(when, sourceOffset, playDuration * clip.speed);
        this.nodes.push({ source, gain });
      }
    }
  }

  stop(): void {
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
