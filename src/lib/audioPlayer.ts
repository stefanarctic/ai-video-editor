import type { Track } from '../types';
import { clipEnd } from '../types';
import { mediaEngine } from './mediaEngine';

interface ScheduledNode {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

/**
 * Schedules audio for timeline playback using the Web Audio API.
 * Every audio-bearing clip (audio clips and video clips with sound) that
 * overlaps the playback range gets an AudioBufferSourceNode scheduled at
 * the right offset. Restarted on every play/seek.
 */
export class AudioPlayer {
  private ctx: AudioContext | null = null;
  private nodes: ScheduledNode[] = [];

  private ensureContext(): AudioContext {
    if (!this.ctx) this.ctx = new AudioContext();
    return this.ctx;
  }

  async start(tracks: Track[], timelineTime: number): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') await ctx.resume();
    this.stop();

    const startAt = ctx.currentTime + 0.05;

    for (const track of tracks) {
      if (track.muted) continue;
      for (const clip of track.clips) {
        if (clip.volume <= 0) continue;
        if (!clip.assetId) continue;
        if (clipEnd(clip) <= timelineTime) continue;

        const asset = mediaEngine.getAsset(clip.assetId);
        if (!asset || !asset.hasAudio) continue;

        const buffer = await mediaEngine.getAudioBuffer(clip.assetId);
        if (!buffer) continue;

        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = clip.speed;

        const gain = ctx.createGain();
        gain.gain.value = clip.volume;
        source.connect(gain).connect(ctx.destination);

        const clipElapsed = Math.max(0, timelineTime - clip.start);
        const sourceOffset = clip.inPoint + clipElapsed * clip.speed;
        const when = startAt + Math.max(0, clip.start - timelineTime);
        const remaining = (clipEnd(clip) - Math.max(timelineTime, clip.start));

        source.start(when, sourceOffset, remaining * clip.speed);
        this.nodes.push({ source, gain });
      }
    }
  }

  stop(): void {
    for (const { source } of this.nodes) {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // already stopped
      }
    }
    this.nodes = [];
  }
}

export const audioPlayer = new AudioPlayer();
