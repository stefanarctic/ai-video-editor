import { useState } from 'react';
import type { MediaKind } from '../types';
import { generateMockMedia, addMockCaptions, addMockMusic } from '../lib/ai/editorTools';

export default function AIPanel() {
  const [kind, setKind] = useState<MediaKind>('image');
  const [prompt, setPrompt] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const generate = async () => {
    setBusy(true);
    setStatus('');
    try {
      setStatus(await generateMockMedia(prompt || `Mock ${kind}`, kind));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ai-panel">
      <label>Mock provider</label>
      <select value={kind} onChange={(event) => setKind(event.target.value as MediaKind)}>
        <option value="image">Image</option>
        <option value="audio">Audio</option>
      </select>

      <label>Prompt</label>
      <textarea
        value={prompt}
        onChange={(event) => setPrompt(event.target.value)}
        placeholder="Cinematic b-roll, upbeat music, product intro..."
        rows={5}
      />

      <button className="primary" onClick={() => void generate()} disabled={busy}>
        {busy ? 'Generating...' : `Generate ${kind}`}
      </button>
      <button onClick={() => void addMockCaptions().then(setStatus)} disabled={busy}>
        Add mock captions
      </button>
      <button onClick={() => void addMockMusic(prompt || 'upbeat background music').then(setStatus)} disabled={busy}>
        Add mock music
      </button>

      {status && <div className="status-box">{status}</div>}
      <p className="empty-note">
        This panel uses provider-agnostic mock adapters. Real video/image/music/STT APIs can replace them later.
      </p>
    </div>
  );
}
