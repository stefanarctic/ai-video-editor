import { useState } from 'react';
import {
  generateMedia,
  getApiKey,
  setApiKey,
  DEFAULT_IMAGE_MODEL,
  DEFAULT_VIDEO_MODEL,
} from '../lib/aiProvider';
import { mediaEngine } from '../lib/mediaEngine';
import { useMediaStore } from '../stores/mediaStore';

export default function AIPanel() {
  const [kind, setKind] = useState<'image' | 'video'>('image');
  const [prompt, setPrompt] = useState('');
  const [imageModel, setImageModel] = useState(DEFAULT_IMAGE_MODEL);
  const [videoModel, setVideoModel] = useState(DEFAULT_VIDEO_MODEL);
  const [apiKey, setApiKeyState] = useState(getApiKey());
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const addAsset = useMediaStore((s) => s.addAsset);

  const model = kind === 'image' ? imageModel : videoModel;

  const generate = async () => {
    setBusy(true);
    setError('');
    setStatus('Starting…');
    try {
      const { blob, filename } = await generateMedia({ prompt, model, kind }, setStatus);
      const file = new File([blob], filename, { type: blob.type });
      const asset = await mediaEngine.importFile(file, {
        prompt,
        model,
        generatedAt: Date.now(),
      });
      addAsset(asset);
      setStatus('Done — added to Media panel.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ai-form">
      <div>
        <label>Type</label>
        <div className="kind-toggle">
          <button className={kind === 'image' ? 'active' : ''} onClick={() => setKind('image')}>
            Image
          </button>
          <button className={kind === 'video' ? 'active' : ''} onClick={() => setKind('video')}>
            Video
          </button>
        </div>
      </div>

      <div>
        <label>Prompt</label>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="A cinematic drone shot over a foggy forest at sunrise…"
        />
      </div>

      <div>
        <label>Model (fal.ai id)</label>
        <input
          type="text"
          value={model}
          onChange={(e) => (kind === 'image' ? setImageModel(e.target.value) : setVideoModel(e.target.value))}
        />
      </div>

      <div>
        <label>fal.ai API key</label>
        <input
          type="password"
          value={apiKey}
          placeholder="fal_…"
          onChange={(e) => {
            setApiKeyState(e.target.value);
            setApiKey(e.target.value.trim());
          }}
        />
      </div>

      <button className="primary" onClick={() => void generate()} disabled={busy || !prompt.trim()}>
        {busy ? 'Generating…' : `Generate ${kind}`}
      </button>

      {status && <div className="ai-status">{status}</div>}
      {error && <div className="ai-error">{error}</div>}

      <p className="ai-note">
        Bring your own key from <a href="https://fal.ai" target="_blank" rel="noreferrer">fal.ai</a>.
        The key is stored locally in your browser and requests go directly to fal.ai — nothing passes
        through any other server. Generated media lands in the Media panel with its prompt and model
        recorded, so you can iterate on it later.
      </p>
    </div>
  );
}
