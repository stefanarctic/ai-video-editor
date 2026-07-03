import { useTimelineStore } from '../stores/timelineStore';
import { mediaEngine } from '../lib/mediaEngine';
import type { Clip } from '../types';

export default function Inspector() {
  const selectedClipId = useTimelineStore((s) => s.selectedClipId);
  const tracks = useTimelineStore((s) => s.tracks);
  const updateClip = useTimelineStore((s) => s.updateClip);

  const clip = selectedClipId
    ? tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId)
    : undefined;

  if (!clip) {
    return (
      <aside className="inspector">
        <div className="empty">
          Select a clip to edit its properties.
          <br />
          <br />
          Space — play/pause
          <br />
          S — split at playhead
          <br />
          Del — delete clip
          <br />
          Ctrl+Z — undo
        </div>
      </aside>
    );
  }

  const asset = clip.assetId ? mediaEngine.getAsset(clip.assetId) : null;
  const patch = (p: Partial<Clip>) => updateClip(clip.id, p);
  const patchTransform = (p: Partial<Clip['transform']>) =>
    patch({ transform: { ...clip.transform, ...p } });

  const hasVisual = clip.kind !== 'audio';
  const hasAudio = clip.kind === 'audio' || (asset?.hasAudio ?? false);

  return (
    <aside className="inspector">
      <h3>{clip.name}</h3>
      <div className="clip-kind">{clip.kind} clip</div>

      {asset?.ai && (
        <div className="ai-provenance">
          <b>AI generated</b>
          <br />
          Model: {asset.ai.model}
          <br />
          Prompt: “{asset.ai.prompt}”
        </div>
      )}

      {clip.kind === 'text' && clip.text && (
        <>
          <div className="field">
            <label>Text</label>
            <textarea
              rows={3}
              value={clip.text.content}
              onChange={(e) => patch({ text: { ...clip.text!, content: e.target.value } })}
            />
          </div>
          <div className="field-row">
            <div className="field">
              <label>Size</label>
              <input
                type="number"
                min={8}
                max={400}
                value={clip.text.fontSize}
                onChange={(e) => patch({ text: { ...clip.text!, fontSize: Number(e.target.value) } })}
              />
            </div>
            <div className="field">
              <label>Color</label>
              <input
                type="color"
                value={clip.text.color}
                onChange={(e) => patch({ text: { ...clip.text!, color: e.target.value } })}
              />
            </div>
          </div>
        </>
      )}

      {clip.kind !== 'image' && clip.kind !== 'text' && (
        <div className="field">
          <label>
            Speed <span className="value">{clip.speed.toFixed(2)}×</span>
          </label>
          <input
            type="range"
            min={0.25}
            max={4}
            step={0.05}
            value={clip.speed}
            onChange={(e) => patch({ speed: Number(e.target.value) })}
          />
        </div>
      )}

      {hasVisual && (
        <>
          <div className="field">
            <label>
              Opacity <span className="value">{Math.round(clip.opacity * 100)}%</span>
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={clip.opacity}
              onChange={(e) => patch({ opacity: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label>
              Scale <span className="value">{clip.transform.scale.toFixed(2)}×</span>
            </label>
            <input
              type="range"
              min={0.1}
              max={4}
              step={0.01}
              value={clip.transform.scale}
              onChange={(e) => patchTransform({ scale: Number(e.target.value) })}
            />
          </div>
          <div className="field-row">
            <div className="field">
              <label>X</label>
              <input
                type="number"
                value={Math.round(clip.transform.x)}
                onChange={(e) => patchTransform({ x: Number(e.target.value) })}
              />
            </div>
            <div className="field">
              <label>Y</label>
              <input
                type="number"
                value={Math.round(clip.transform.y)}
                onChange={(e) => patchTransform({ y: Number(e.target.value) })}
              />
            </div>
          </div>
          <div className="field">
            <label>
              Rotation <span className="value">{Math.round(clip.transform.rotation)}°</span>
            </label>
            <input
              type="range"
              min={-180}
              max={180}
              step={1}
              value={clip.transform.rotation}
              onChange={(e) => patchTransform({ rotation: Number(e.target.value) })}
            />
          </div>
        </>
      )}

      {hasAudio && (
        <div className="field">
          <label>
            Volume <span className="value">{Math.round(clip.volume * 100)}%</span>
          </label>
          <input
            type="range"
            min={0}
            max={2}
            step={0.01}
            value={clip.volume}
            onChange={(e) => patch({ volume: Number(e.target.value) })}
          />
        </div>
      )}
    </aside>
  );
}
