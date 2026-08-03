import type { AiProvenance, MediaAsset, MediaKind, Track } from '../../types';
import { clipEnd, sourceTimeAt } from '../../types';
import { uid } from '../util';
import type { StoredMediaRecord } from './mediaDb';
import { deleteMediaRecord, putMediaRecord } from './mediaDb';

interface RuntimeRecord {
  asset: MediaAsset;
  blob: Blob;
  thumbnailBlob: Blob | null;
  image: HTMLImageElement | null;
  poster: HTMLImageElement | null;
  video: HTMLVideoElement | null;
  audioBuffer: AudioBuffer | null;
  audioPromise: Promise<AudioBuffer | null> | null;
}

class MediaRuntime {
  private records = new Map<string, RuntimeRecord>();
  private audioContext: AudioContext | null = null;

  async importFile(file: File, ai: AiProvenance | null = null): Promise<MediaAsset> {
    const kind = mediaKindFromFile(file);
    const objectUrl = URL.createObjectURL(file);

    try {
      const asset =
        kind === 'image'
          ? await this.importImage(file, objectUrl, ai)
          : await this.importTimedMedia(file, objectUrl, kind, ai);
      await this.persistRecord(asset.id);
      return asset;
    } catch (error) {
      URL.revokeObjectURL(objectUrl);
      throw error;
    }
  }

  addGeneratedBlob(blob: Blob, name: string, ai: AiProvenance): Promise<MediaAsset> {
    const file = new File([blob], name, { type: blob.type });
    return this.importFile(file, ai);
  }

  async restoreStored(stored: StoredMediaRecord): Promise<MediaAsset> {
    if (this.records.has(stored.id)) {
      return this.records.get(stored.id)!.asset;
    }

    const objectUrl = URL.createObjectURL(stored.blob);
    const thumbnailUrl =
      stored.thumbnailBlob != null
        ? URL.createObjectURL(stored.thumbnailBlob)
        : stored.kind === 'image'
          ? objectUrl
          : null;

    try {
      if (stored.kind === 'image') {
        const image = await loadImage(objectUrl);
        const asset: MediaAsset = {
          id: stored.id,
          name: stored.name,
          kind: 'image',
          duration: stored.duration,
          width: stored.width || image.naturalWidth,
          height: stored.height || image.naturalHeight,
          hasAudio: false,
          size: stored.size,
          objectUrl,
          thumbnailUrl: thumbnailUrl ?? objectUrl,
          ai: stored.ai,
        };
        this.records.set(asset.id, {
          asset,
          blob: stored.blob,
          thumbnailBlob: stored.thumbnailBlob,
          image,
          poster: image,
          video: null,
          audioBuffer: null,
          audioPromise: null,
        });
        logObjectUrls(asset);
        return asset;
      }

      const element =
        stored.kind === 'video' ? document.createElement('video') : document.createElement('audio');
      element.preload = stored.kind === 'video' ? 'auto' : 'metadata';
      element.crossOrigin = 'anonymous';
      element.src = objectUrl;
      if (element instanceof HTMLVideoElement) {
        element.muted = true;
        element.playsInline = true;
      }
      element.load();
      await waitForMetadata(element);

      const video = element instanceof HTMLVideoElement ? element : null;
      let resolvedThumbnailUrl = thumbnailUrl;
      let thumbnailBlob = stored.thumbnailBlob;
      if (!resolvedThumbnailUrl && video) {
        const made = await makeVideoThumbnail(video, stored.duration || element.duration);
        resolvedThumbnailUrl = made?.url ?? null;
        thumbnailBlob = made?.blob ?? null;
      }
      const poster = resolvedThumbnailUrl ? await loadImage(resolvedThumbnailUrl).catch(() => null) : null;

      const asset: MediaAsset = {
        id: stored.id,
        name: stored.name,
        kind: stored.kind,
        duration: stored.duration || (Number.isFinite(element.duration) ? element.duration : 0),
        width: stored.width || video?.videoWidth || 0,
        height: stored.height || video?.videoHeight || 0,
        hasAudio: stored.hasAudio,
        size: stored.size,
        objectUrl,
        thumbnailUrl: resolvedThumbnailUrl,
        ai: stored.ai,
      };

      this.records.set(asset.id, {
        asset,
        blob: stored.blob,
        thumbnailBlob,
        image: null,
        poster,
        video,
        audioBuffer: null,
        audioPromise: null,
      });
      logObjectUrls(asset);
      return asset;
    } catch (error) {
      URL.revokeObjectURL(objectUrl);
      if (thumbnailUrl && thumbnailUrl !== objectUrl) URL.revokeObjectURL(thumbnailUrl);
      throw error;
    }
  }

  getAsset(assetId: string): MediaAsset | undefined {
    return this.records.get(assetId)?.asset;
  }

  getImage(assetId: string): HTMLImageElement | null {
    return this.records.get(assetId)?.image ?? null;
  }

  getVideo(assetId: string): HTMLVideoElement | null {
    return this.records.get(assetId)?.video ?? null;
  }

  getPoster(assetId: string): HTMLImageElement | null {
    return this.records.get(assetId)?.poster ?? this.records.get(assetId)?.image ?? null;
  }

  getBlob(assetId: string): Blob | null {
    return this.records.get(assetId)?.blob ?? null;
  }

  getObjectUrls(): Array<Pick<MediaAsset, 'id' | 'name' | 'kind' | 'objectUrl' | 'thumbnailUrl'>> {
    return [...this.records.values()].map(({ asset }) => ({
      id: asset.id,
      name: asset.name,
      kind: asset.kind,
      objectUrl: asset.objectUrl,
      thumbnailUrl: asset.thumbnailUrl,
    }));
  }

  pauseAllVideos(): void {
    for (const record of this.records.values()) {
      record.video?.pause();
    }
  }

  syncPreviewVideos(tracks: Track[], timelineTime: number, playing = false): void {
    const active = new Set<string>();

    for (const track of tracks) {
      if (track.kind !== 'video' || track.hidden) continue;
      for (const clip of track.clips) {
        if (clip.kind !== 'video' || !clip.assetId) continue;
        if (timelineTime < clip.start || timelineTime >= clipEnd(clip)) continue;

        const record = this.records.get(clip.assetId);
        if (!record?.video) continue;
        const video = record.video;
        const rawSourceTime = Math.max(0, sourceTimeAt(clip, timelineTime));
        const maxSourceTime = Number.isFinite(video.duration)
          ? Math.max(0, video.duration - 0.01)
          : rawSourceTime;
        const sourceTime = Math.min(rawSourceTime, maxSourceTime);

        active.add(clip.assetId);
        video.muted = true;
        video.playsInline = true;
        video.playbackRate = clip.speed;

        if (!playing) {
          if (!video.paused) video.pause();
          if (!video.seeking && Math.abs(video.currentTime - sourceTime) > 0.04) {
            video.currentTime = sourceTime;
          }
          continue;
        }

        if (video.paused || video.ended) {
          if (Math.abs(video.currentTime - sourceTime) > 0.05) {
            video.currentTime = sourceTime;
          }
          void video.play().catch(() => undefined);
        } else if (!video.seeking && Math.abs(video.currentTime - sourceTime) > 0.45) {
          video.currentTime = sourceTime;
        }
      }
    }

    for (const [assetId, record] of this.records) {
      if (record.video && !active.has(assetId)) {
        record.video.pause();
      }
    }
  }

  async getAudioBuffer(assetId: string): Promise<AudioBuffer | null> {
    const record = this.records.get(assetId);
    if (!record || !record.asset.hasAudio) return null;
    if (record.audioBuffer) return record.audioBuffer;
    if (record.audioPromise) return record.audioPromise;

    record.audioPromise = (async () => {
      try {
        const context = this.getAudioContext();
        const arrayBuffer = await record.blob.arrayBuffer();
        const decoded = await context.decodeAudioData(arrayBuffer.slice(0));
        record.audioBuffer = decoded;
        return decoded;
      } catch (error) {
        console.warn(`Could not decode audio for ${record.asset.name}`, error);
        return null;
      } finally {
        record.audioPromise = null;
      }
    })();

    return record.audioPromise;
  }

  dispose(assetId: string): void {
    const record = this.records.get(assetId);
    if (!record) return;
    URL.revokeObjectURL(record.asset.objectUrl);
    if (record.asset.thumbnailUrl && record.asset.thumbnailUrl !== record.asset.objectUrl) {
      URL.revokeObjectURL(record.asset.thumbnailUrl);
    }
    record.video?.removeAttribute('src');
    record.video?.load();
    this.records.delete(assetId);
    void deleteMediaRecord(assetId).catch((error) => {
      console.warn(`Could not delete persisted media ${assetId}`, error);
    });
  }

  private async persistRecord(assetId: string): Promise<void> {
    const record = this.records.get(assetId);
    if (!record) return;
    try {
      await putMediaRecord({
        id: record.asset.id,
        name: record.asset.name,
        kind: record.asset.kind,
        duration: record.asset.duration,
        width: record.asset.width,
        height: record.asset.height,
        hasAudio: record.asset.hasAudio,
        size: record.asset.size,
        mimeType: record.blob.type || 'application/octet-stream',
        ai: record.asset.ai,
        blob: record.blob,
        thumbnailBlob: record.thumbnailBlob,
      });
    } catch (error) {
      console.warn(`Could not persist media ${record.asset.name}`, error);
    }
  }

  private async importImage(file: File, objectUrl: string, ai: AiProvenance | null): Promise<MediaAsset> {
    const image = await loadImage(objectUrl);
    const asset: MediaAsset = {
      id: uid('asset_'),
      name: file.name,
      kind: 'image',
      duration: 4,
      width: image.naturalWidth,
      height: image.naturalHeight,
      hasAudio: false,
      size: file.size,
      objectUrl,
      thumbnailUrl: objectUrl,
      ai,
    };
    this.records.set(asset.id, {
      asset,
      blob: file,
      thumbnailBlob: null,
      image,
      poster: image,
      video: null,
      audioBuffer: null,
      audioPromise: null,
    });
    logObjectUrls(asset);
    return asset;
  }

  private async importTimedMedia(
    file: File,
    objectUrl: string,
    kind: Exclude<MediaKind, 'image'>,
    ai: AiProvenance | null,
  ): Promise<MediaAsset> {
    const element = kind === 'video' ? document.createElement('video') : document.createElement('audio');
    element.preload = kind === 'video' ? 'auto' : 'metadata';
    element.crossOrigin = 'anonymous';
    element.src = objectUrl;
    if (element instanceof HTMLVideoElement) {
      element.muted = true;
      element.playsInline = true;
    }
    element.load();

    await waitForMetadata(element);
    const duration = Number.isFinite(element.duration) ? element.duration : 0;
    const video = element instanceof HTMLVideoElement ? element : null;
    const thumbnail = video ? await makeVideoThumbnail(video, duration) : null;
    const thumbnailUrl = thumbnail?.url ?? null;
    const poster = thumbnailUrl ? await loadImage(thumbnailUrl).catch(() => null) : null;
    const asset: MediaAsset = {
      id: uid('asset_'),
      name: file.name,
      kind,
      duration,
      width: video?.videoWidth ?? 0,
      height: video?.videoHeight ?? 0,
      hasAudio: kind === 'audio' || kind === 'video',
      size: file.size,
      objectUrl,
      thumbnailUrl,
      ai,
    };

    this.records.set(asset.id, {
      asset,
      blob: file,
      thumbnailBlob: thumbnail?.blob ?? null,
      image: null,
      poster,
      video,
      audioBuffer: null,
      audioPromise: null,
    });
    logObjectUrls(asset);
    return asset;
  }

  private getAudioContext(): AudioContext {
    this.audioContext ??= new AudioContext();
    return this.audioContext;
  }
}

function mediaKindFromFile(file: File): MediaKind {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('audio/')) return 'audio';
  return 'video';
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not load image.'));
    image.src = url;
  });
}

function waitForMetadata(element: HTMLMediaElement): Promise<void> {
  return new Promise((resolve, reject) => {
    if (element.readyState >= 1) {
      resolve();
      return;
    }
    const cleanup = () => {
      element.removeEventListener('loadedmetadata', onLoaded);
      element.removeEventListener('error', onError);
    };
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Could not load media metadata.'));
    };
    element.addEventListener('loadedmetadata', onLoaded, { once: true });
    element.addEventListener('error', onError, { once: true });
  });
}

async function makeVideoThumbnail(
  video: HTMLVideoElement,
  duration: number,
): Promise<{ url: string; blob: Blob } | null> {
  if (!video.videoWidth || !video.videoHeight) return null;
  const targetTime = Math.min(Math.max(0.05, duration * 0.08), Math.max(0.05, duration - 0.05));
  await seekMedia(video, targetTime).catch(() => undefined);
  const canvas = document.createElement('canvas');
  const width = 240;
  const height = Math.max(1, Math.round((video.videoHeight / video.videoWidth) * width));
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')?.drawImage(video, 0, 0, width, height);
  return await new Promise((resolve) => {
    canvas.toBlob(
      (blob) => resolve(blob ? { url: URL.createObjectURL(blob), blob } : null),
      'image/jpeg',
      0.72,
    );
  });
}

export function seekMedia(element: HTMLMediaElement, time: number): Promise<void> {
  const duration = Number.isFinite(element.duration) ? element.duration : time;
  const safeTime = Math.min(Math.max(0, time), Math.max(0, duration - 0.01));
  if (Math.abs(element.currentTime - safeTime) < 0.02) {
    return waitForFrame(element);
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      cleanup();
      fn();
    };
    const cleanup = () => {
      element.removeEventListener('seeked', onSeeked);
      element.removeEventListener('error', onError);
    };
    const onSeeked = () => {
      finish(() => {
        waitForFrame(element).then(resolve, reject);
      });
    };
    const onError = () => {
      finish(() => reject(new Error('Could not seek media.')));
    };
    const timeout = window.setTimeout(() => {
      finish(() => {
        waitForFrame(element).then(resolve, resolve);
      });
    }, 2000);
    element.addEventListener('seeked', onSeeked);
    element.addEventListener('error', onError, { once: true });
    try {
      element.currentTime = safeTime;
    } catch {
      finish(() => reject(new Error('Could not seek media.')));
    }
  });
}

function waitForFrame(element: HTMLMediaElement): Promise<void> {
  if (element.readyState >= 2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      element.removeEventListener('loadeddata', onReady);
      element.removeEventListener('canplay', onReady);
      element.removeEventListener('error', onError);
      window.clearTimeout(timeout);
    };
    const onReady = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Could not decode a media frame.'));
    };
    const timeout = window.setTimeout(() => {
      cleanup();
      resolve();
    }, 500);
    element.addEventListener('loadeddata', onReady, { once: true });
    element.addEventListener('canplay', onReady, { once: true });
    element.addEventListener('error', onError, { once: true });
  });
}

export const mediaRuntime = new MediaRuntime();

if (import.meta.hot) {
  import.meta.hot.accept(() => {
    window.location.reload();
  });
}

if (import.meta.env.DEV) {
  Object.assign(window, {
    printMediaObjectUrls: () => {
      const urls = mediaRuntime.getObjectUrls();
      console.table(urls);
      return urls;
    },
  });
}

function logObjectUrls(asset: MediaAsset): void {
  if (!import.meta.env.DEV) return;
  console.info('[mediaRuntime] imported asset object URLs', {
    id: asset.id,
    name: asset.name,
    kind: asset.kind,
    objectUrl: asset.objectUrl,
    thumbnailUrl: asset.thumbnailUrl,
  });
}
