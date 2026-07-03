import {
  Input,
  ALL_FORMATS,
  BlobSource,
  CanvasSink,
  AudioSampleSink,
  VideoSampleSink,
} from 'mediabunny';
import type { MediaAsset, MediaType } from '../types';
import { uid } from './util';

interface AssetRuntime {
  /** Input used for metadata, thumbnail, and audio decoding. */
  input: Input | null;
  /** Dedicated input for the playback frame sink, so it never conflicts
   *  with the thumbnail/audio decoders on the shared input. */
  frameInput: Input | null;
  canvasSink: CanvasSink | null;
  image: HTMLImageElement | null;
  audioBuffer: AudioBuffer | null;
  audioDecodePromise: Promise<AudioBuffer | null> | null;
  /** Earliest decodable timestamp in the file (often > 0 for MP4). Null until probed. */
  firstTimestamp: number | null;
}

/**
 * Owns the decoding side of every imported asset: metadata probing,
 * thumbnails, video frame access (WebCodecs via Mediabunny) and full
 * audio decoding for Web Audio playback/mixing.
 */
class MediaEngine {
  private runtimes = new Map<string, AssetRuntime>();
  private assets = new Map<string, MediaAsset>();

  getAsset(id: string): MediaAsset | undefined {
    return this.assets.get(id);
  }

  private runtime(assetId: string): AssetRuntime {
    let rt = this.runtimes.get(assetId);
    if (!rt) {
      rt = { input: null, frameInput: null, canvasSink: null, image: null, audioBuffer: null, audioDecodePromise: null, firstTimestamp: null };
      this.runtimes.set(assetId, rt);
    }
    return rt;
  }

  async importFile(file: File, ai: MediaAsset['ai'] = null): Promise<MediaAsset> {
    const mime = file.type;
    let type: MediaType;
    if (mime.startsWith('image/')) type = 'image';
    else if (mime.startsWith('audio/')) type = 'audio';
    else type = 'video';

    const url = URL.createObjectURL(file);
    const id = uid('asset_');

    if (type === 'image') {
      const img = await loadImage(url);
      const asset: MediaAsset = {
        id, name: file.name, type, file, url,
        duration: 0, width: img.naturalWidth, height: img.naturalHeight,
        hasAudio: false, thumbnail: url, ai,
      };
      this.assets.set(id, asset);
      this.runtime(id).image = img;
      return asset;
    }

    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
    const duration = await input.computeDuration();
    const videoTrack = await input.getPrimaryVideoTrack();
    const audioTrack = await input.getPrimaryAudioTrack();

    let width = 0;
    let height = 0;
    let thumbnail: string | null = null;
    let realType: MediaType = type;

    if (videoTrack && (await videoTrack.canDecode())) {
      width = await videoTrack.getDisplayWidth();
      height = await videoTrack.getDisplayHeight();
      const firstTs = await videoTrack.getFirstTimestamp();
      this.runtime(id).firstTimestamp = firstTs;
      const thumbTime = Math.max(firstTs, Math.min(0.5, duration / 2));
      // Full-size sink so we can also recover real dimensions if the track
      // metadata reports 0 (happens with some containers).
      const probeSink = new CanvasSink(videoTrack);
      const probe = await probeSink.getCanvas(thumbTime);
      if (probe) {
        if (width <= 0) width = probe.canvas.width;
        if (height <= 0) height = probe.canvas.height;
        thumbnail = await canvasToUrl(downscale(probe.canvas, 200));
      }
    } else {
      realType = 'audio';
    }

    const asset: MediaAsset = {
      id, name: file.name, type: realType, file, url,
      duration, width, height,
      hasAudio: !!audioTrack && (await audioTrack.canDecode()),
      thumbnail, ai,
    };
    this.assets.set(id, asset);
    this.runtime(id).input = input;
    return asset;
  }

  /** Get a decoded frame (as a canvas) for a video asset at the given source time. */
  async getFrame(assetId: string, sourceTime: number): Promise<CanvasImageSource | null> {
    const asset = this.assets.get(assetId);
    if (!asset) return null;
    if (asset.type === 'image') return this.runtime(assetId).image;

    const rt = this.runtime(assetId);
    try {
      if (!rt.canvasSink) {
        // Use a dedicated Input for frame playback so it doesn't conflict with
        // the thumbnail/audio sinks already reading the shared input.
        if (!rt.frameInput) {
          rt.frameInput = new Input({ formats: ALL_FORMATS, source: new BlobSource(asset.file) });
        }
        const track = await rt.frameInput.getPrimaryVideoTrack();
        if (!track || !(await track.canDecode())) return null;
        if (rt.firstTimestamp === null) {
          rt.firstTimestamp = await track.getFirstTimestamp();
        }
        rt.canvasSink = new CanvasSink(track);
      }
      const firstTs = rt.firstTimestamp ?? 0;
      // Many containers (MP4/MOV) start their first frame above t=0; requesting
      // exactly 0 returns null from Mediabunny and leaves the preview black.
      const t = Math.max(firstTs, Math.min(Math.max(0, sourceTime), asset.duration - 0.001));

      const result = await rt.canvasSink.getCanvas(t);
      if (result?.canvas) return result.canvas;

      // Fallback: draw via VideoSampleSink into a scratch canvas
      // (frameInput is always set once canvasSink exists)
      const track = await rt.frameInput!.getPrimaryVideoTrack();
      if (!track) return null;
      const sink = new VideoSampleSink(track);
      const sample = await sink.getSample(t);
      if (!sample) return null;
      const scratch = document.createElement('canvas');
      scratch.width = asset.width;
      scratch.height = asset.height;
      const ctx = scratch.getContext('2d');
      if (!ctx) { sample.close(); return null; }
      sample.draw(ctx, 0, 0);
      sample.close();
      return scratch;
    } catch (err) {
      console.error('getFrame failed for', asset.name, 'at', sourceTime, err);
      return null;
    }
  }

  /**
   * Decode the entire audio track of an asset into a single AudioBuffer.
   * Cached per asset. Fine for typical clips; long files pay a one-time cost.
   */
  async getAudioBuffer(assetId: string): Promise<AudioBuffer | null> {
    const rt = this.runtime(assetId);
    if (rt.audioBuffer) return rt.audioBuffer;
    if (rt.audioDecodePromise) return rt.audioDecodePromise;

    rt.audioDecodePromise = (async () => {
      const asset = this.assets.get(assetId);
      if (!asset || !asset.hasAudio || !rt.input) return null;
      const track = await rt.input.getPrimaryAudioTrack();
      if (!track || !(await track.canDecode())) return null;

      const sampleRate = await track.getSampleRate();
      const channels = await track.getNumberOfChannels();
      const totalFrames = Math.ceil(asset.duration * sampleRate) + sampleRate;
      const buffer = new AudioBuffer({ numberOfChannels: channels, length: totalFrames, sampleRate });

      const sink = new AudioSampleSink(track);
      const scratch = new Float32Array(16384);
      for await (const sample of sink.samples()) {
        const frameOffset = Math.round(sample.timestamp * sampleRate);
        const src = sample.toAudioBuffer();
        for (let ch = 0; ch < Math.min(channels, src.numberOfChannels); ch++) {
          const data = src.length <= scratch.length ? scratch.subarray(0, src.length) : new Float32Array(src.length);
          src.copyFromChannel(data, ch);
          if (frameOffset >= 0 && frameOffset + src.length <= totalFrames) {
            buffer.copyToChannel(data, ch, frameOffset);
          }
        }
        sample.close();
      }
      rt.audioBuffer = buffer;
      return buffer;
    })();

    return rt.audioDecodePromise;
  }

  dispose(assetId: string) {
    const asset = this.assets.get(assetId);
    if (asset) URL.revokeObjectURL(asset.url);
    this.runtimes.delete(assetId);
    this.assets.delete(assetId);
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

/** Downscale a canvas to a target width (preserving aspect) for thumbnails. */
function downscale(src: HTMLCanvasElement | OffscreenCanvas, targetW: number): HTMLCanvasElement | OffscreenCanvas {
  if (src.width <= targetW) return src;
  const scale = targetW / src.width;
  const out = document.createElement('canvas');
  out.width = targetW;
  out.height = Math.max(1, Math.round(src.height * scale));
  const ctx = out.getContext('2d');
  if (ctx) ctx.drawImage(src, 0, 0, out.width, out.height);
  return out;
}

async function canvasToUrl(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<string> {
  if (canvas instanceof OffscreenCanvas) {
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.7 });
    return URL.createObjectURL(blob);
  }
  return canvas.toDataURL('image/jpeg', 0.7);
}

export const mediaEngine = new MediaEngine();
