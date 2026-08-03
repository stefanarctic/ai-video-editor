import type {
  ChatAdapter,
  GeneratedMedia,
  MediaGenerationAdapter,
  MusicGenerationAdapter,
  SpeechToTextAdapter,
} from './adapters';
import type { CaptionSegment } from '../../types';

export const mockMediaAdapter: MediaGenerationAdapter = {
  id: 'mock-media',
  label: 'Mock Media',
  async generate(request): Promise<GeneratedMedia> {
    if (request.kind === 'audio') {
      return mockMusicAdapter.generate(request.prompt, request.duration ?? 12);
    }
    const blob = await renderPromptImage(request.prompt, request.kind === 'video' ? '#2f5cff' : '#7c4dff');
    return {
      blob,
      filename: `mock-${request.kind}-${Date.now()}.png`,
      model: request.kind === 'video' ? 'mock-video-still-v1' : 'mock-image-v1',
      provider: 'mock',
    };
  },
};

export const mockSpeechAdapter: SpeechToTextAdapter = {
  id: 'mock-stt',
  label: 'Mock Speech To Text',
  async transcribe(duration, hint): Promise<CaptionSegment[]> {
    const words = (hint || 'AI edited video with clear subtitles and polished pacing')
      .replace(/\.[^.]+$/, '')
      .split(/[\s_-]+/)
      .filter(Boolean);
    const chunks = chunkWords(words.length ? words : ['AI', 'edited', 'video'], 4);
    const segmentDuration = Math.max(1.4, Math.min(3, duration / Math.max(1, chunks.length)));
    return chunks.map((chunk, index) => ({
      start: Math.min(duration, index * segmentDuration),
      end: Math.min(duration, index * segmentDuration + segmentDuration * 0.85),
      text: chunk.join(' '),
    })).filter((segment) => segment.end > segment.start);
  },
};

export const mockMusicAdapter: MusicGenerationAdapter = {
  id: 'mock-music',
  label: 'Mock Music',
  async generate(prompt, duration): Promise<GeneratedMedia> {
    const blob = synthWav(duration, prompt);
    return {
      blob,
      filename: `mock-music-${Date.now()}.wav`,
      model: 'mock-synth-v1',
      provider: 'mock',
    };
  },
};

export const mockChatAdapter: ChatAdapter = {
  id: 'mock-chat',
  label: 'Mock Editor Chat',
  async respond(prompt): Promise<string> {
    const lower = prompt.toLowerCase();
    if (lower.includes('rough') || lower.includes('assemble') || lower.includes('edit')) {
      return 'I created a rough cut from the media bin and placed clips on the timeline.';
    }
    if (lower.includes('caption') || lower.includes('subtitle')) {
      return 'I added generated subtitle clips to the timeline.';
    }
    if (lower.includes('music') || lower.includes('song')) {
      return 'I generated a mock background music track and added it to audio.';
    }
    if (lower.includes('split')) return 'I split the selected clip at the playhead.';
    if (lower.includes('delete')) return 'I deleted the selected clip.';
    if (lower.includes('move')) return 'I moved the selected clip.';
    if (lower.includes('generate')) return 'I generated mock media and added it to the project.';
    return 'I can assemble rough cuts, add captions, generate music, split or move clips, and create mock AI media.';
  },
};

async function renderPromptImage(prompt: string, accent: string): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not render mock media.');

  const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, '#111827');
  gradient.addColorStop(1, accent);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let i = 0; i < 14; i++) {
    ctx.beginPath();
    ctx.arc(120 + i * 92, 110 + (i % 5) * 95, 70, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 54px Inter, system-ui, sans-serif';
  ctx.fillText('Mock AI Media', 72, 120);
  ctx.font = '500 34px Inter, system-ui, sans-serif';
  wrapText(ctx, prompt || 'Generated clip', 72, 210, 1040, 48);

  return await new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode mock media.'))), 'image/png');
  });
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number): void {
  const words = text.split(/\s+/);
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      ctx.fillText(line, x, y);
      line = word;
      y += lineHeight;
    } else {
      line = next;
    }
  }
  if (line) ctx.fillText(line, x, y);
}

function chunkWords(words: string[], size: number): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < words.length; i += size) chunks.push(words.slice(i, i + size));
  return chunks;
}

function synthWav(duration: number, prompt: string): Blob {
  const sampleRate = 44_100;
  const seconds = Math.max(2, Math.min(120, duration));
  const sampleCount = Math.floor(seconds * sampleRate);
  const data = new Int16Array(sampleCount);
  const seed = [...prompt].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const root = 180 + (seed % 180);

  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleRate;
    const beat = Math.sin(2 * Math.PI * 2 * t) > 0.86 ? 0.5 : 0;
    const tone = Math.sin(2 * Math.PI * root * t) * 0.22
      + Math.sin(2 * Math.PI * root * 1.5 * t) * 0.12
      + beat;
    const fade = Math.min(1, t / 0.4, (seconds - t) / 0.8);
    data[i] = Math.max(-1, Math.min(1, tone * fade)) * 0x7fff;
  }

  const buffer = new ArrayBuffer(44 + data.byteLength);
  const view = new DataView(buffer);
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + data.byteLength, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, data.byteLength, true);
  new Uint8Array(buffer, 44).set(new Uint8Array(data.buffer));
  return new Blob([buffer], { type: 'audio/wav' });
}

function writeString(view: DataView, offset: number, value: string): void {
  for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
}
