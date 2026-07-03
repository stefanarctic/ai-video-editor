/**
 * AI media generation via fal.ai (bring your own key).
 * Uses the queue API so long-running video jobs don't time out.
 * The provider abstraction keeps the door open for Replicate etc. later.
 */

export interface GenerationRequest {
  prompt: string;
  model: string;
  kind: 'image' | 'video';
}

export interface GenerationResult {
  blob: Blob;
  filename: string;
}

export const DEFAULT_IMAGE_MODEL = 'fal-ai/flux/schnell';
export const DEFAULT_VIDEO_MODEL = 'fal-ai/kling-video/v1/standard/text-to-video';

const KEY_STORAGE = 'ai-video-editor:fal-key';

export function getApiKey(): string {
  return localStorage.getItem(KEY_STORAGE) ?? '';
}

export function setApiKey(key: string): void {
  if (key) localStorage.setItem(KEY_STORAGE, key);
  else localStorage.removeItem(KEY_STORAGE);
}

interface QueueSubmitResponse {
  request_id: string;
  status_url: string;
  response_url: string;
}

export async function generateMedia(
  req: GenerationRequest,
  onStatus: (status: string) => void,
): Promise<GenerationResult> {
  const key = getApiKey();
  if (!key) throw new Error('No API key set. Add your fal.ai key in the AI panel.');

  const headers = {
    'Authorization': `Key ${key}`,
    'Content-Type': 'application/json',
  };

  onStatus('Submitting job…');
  const submitRes = await fetch(`https://queue.fal.run/${req.model}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ prompt: req.prompt }),
  });
  if (!submitRes.ok) {
    throw new Error(`Submission failed (${submitRes.status}): ${await submitRes.text()}`);
  }
  const job = (await submitRes.json()) as QueueSubmitResponse;

  // Poll until done
  const started = Date.now();
  const timeoutMs = 10 * 60 * 1000;
  for (;;) {
    if (Date.now() - started > timeoutMs) throw new Error('Generation timed out after 10 minutes.');
    await sleep(2500);

    const statusRes = await fetch(job.status_url, { headers });
    if (!statusRes.ok) throw new Error(`Status check failed (${statusRes.status}).`);
    const status = (await statusRes.json()) as { status: string; queue_position?: number };

    if (status.status === 'COMPLETED') break;
    if (status.status === 'IN_QUEUE') {
      onStatus(`In queue (position ${status.queue_position ?? '?'})…`);
    } else {
      onStatus('Generating…');
    }
  }

  onStatus('Downloading result…');
  const resultRes = await fetch(job.response_url, { headers });
  if (!resultRes.ok) throw new Error(`Result fetch failed (${resultRes.status}).`);
  const result = await resultRes.json();

  const url = extractMediaUrl(result, req.kind);
  if (!url) throw new Error('Could not find a media URL in the generation result.');

  const mediaRes = await fetch(url);
  const blob = await mediaRes.blob();
  const ext = req.kind === 'image' ? 'png' : 'mp4';
  const filename = `ai-${req.kind}-${Date.now()}.${ext}`;
  return { blob, filename };
}

function extractMediaUrl(result: unknown, kind: 'image' | 'video'): string | null {
  const r = result as Record<string, unknown>;
  if (kind === 'video') {
    const video = r.video as { url?: string } | undefined;
    if (video?.url) return video.url;
  }
  const images = r.images as { url?: string }[] | undefined;
  if (images?.[0]?.url) return images[0].url;
  const image = r.image as { url?: string } | undefined;
  if (image?.url) return image.url;
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
