import type { TimelineClip } from '../types';
import { mediaRuntime } from '../lib/media/mediaRuntime';
import { useTimelineStore } from '../stores/timelineStore';

export default function Inspector() {
  const selectedClipId = useTimelineStore((state) => state.selectedClipId);
  const tracks = useTimelineStore((state) => state.tracks);
  const commit = useTimelineStore((state) => state.commit);
  const updateClip = useTimelineStore((state) => state.updateClip);
  const clip = selectedClipId
    ? tracks.flatMap((track) => track.clips).find((item) => item.id === selectedClipId)
    : null;

  if (!clip) {
    return (
      <aside className="inspector">
        <h3>Inspector</h3>
        <p className="empty-note">Select a clip to edit it. Space plays, S splits, Delete removes, Ctrl+Z undoes.</p>
      </aside>
    );
  }

  const asset = clip.assetId ? mediaRuntime.getAsset(clip.assetId) : null;
  const patch = (data: Partial<TimelineClip>) => {
    commit();
    updateClip(clip.id, data);
  };
  const patchTransform = (data: Partial<TimelineClip['transform']>) =>
    patch({ transform: { ...clip.transform, ...data } });

  return (
    <aside className="inspector">
      <h3>{clip.name}</h3>
      <div className="clip-kind">{clip.kind} clip</div>

      {asset?.ai && (
        <div className="status-box">
          <strong>AI generated</strong>
          <span>{asset.ai.provider} · {asset.ai.model}</span>
          <span>{asset.ai.prompt}</span>
        </div>
      )}

      {clip.text && (
        <>
          <label>Text</label>
          <textarea
            value={clip.text.content}
            rows={3}
            onChange={(event) => patch({ text: { ...clip.text!, content: event.target.value } })}
          />
          <div className="field-row">
            <label>
              Size
              <input
                type="number"
                min={10}
                max={240}
                value={clip.text.fontSize}
                onChange={(event) => patch({ text: { ...clip.text!, fontSize: Number(event.target.value) } })}
              />
            </label>
            <label>
              Color
              <input
                type="color"
                value={clip.text.color}
                onChange={(event) => patch({ text: { ...clip.text!, color: event.target.value } })}
              />
            </label>
          </div>
        </>
      )}

      <label>
        Start
        <input type="number" value={clip.start.toFixed(2)} onChange={(event) => patch({ start: Number(event.target.value) })} />
      </label>
      <label>
        Duration
        <input
          type="number"
          min={0.05}
          value={clip.duration.toFixed(2)}
          onChange={(event) => patch({ duration: Math.max(0.05, Number(event.target.value)) })}
        />
      </label>

      {clip.kind !== 'image' && clip.kind !== 'text' && (
        <label>
          Speed {clip.speed.toFixed(2)}x
          <input type="range" min={0.25} max={3} step={0.05} value={clip.speed} onChange={(event) => patch({ speed: Number(event.target.value) })} />
        </label>
      )}

      {clip.kind !== 'audio' && (
        <>
          <label>
            Opacity {Math.round(clip.opacity * 100)}%
            <input type="range" min={0} max={1} step={0.01} value={clip.opacity} onChange={(event) => patch({ opacity: Number(event.target.value) })} />
          </label>
          <label>
            Fit
            <select value={clip.transform.fit} onChange={(event) => patchTransform({ fit: event.target.value as TimelineClip['transform']['fit'] })}>
              <option value="contain">Contain</option>
              <option value="cover">Cover</option>
            </select>
          </label>
          <label>
            Scale {clip.transform.scale.toFixed(2)}x
            <input type="range" min={0.1} max={4} step={0.01} value={clip.transform.scale} onChange={(event) => patchTransform({ scale: Number(event.target.value) })} />
          </label>
          <div className="field-row">
            <label>
              X
              <input type="number" value={Math.round(clip.transform.x)} onChange={(event) => patchTransform({ x: Number(event.target.value) })} />
            </label>
            <label>
              Y
              <input type="number" value={Math.round(clip.transform.y)} onChange={(event) => patchTransform({ y: Number(event.target.value) })} />
            </label>
          </div>
          <label>
            Rotation
            <input type="range" min={-180} max={180} step={1} value={clip.transform.rotation} onChange={(event) => patchTransform({ rotation: Number(event.target.value) })} />
          </label>
        </>
      )}

      {(clip.kind === 'audio' || asset?.hasAudio) && (
        <label>
          Volume {Math.round(clip.volume * 100)}%
          <input type="range" min={0} max={2} step={0.01} value={clip.volume} onChange={(event) => patch({ volume: Number(event.target.value) })} />
        </label>
      )}
    </aside>
  );
}
