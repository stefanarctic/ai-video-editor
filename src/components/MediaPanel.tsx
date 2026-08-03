import { useRef, useState } from 'react';
import type { DragEvent } from 'react';
import type { MediaAsset } from '../types';
import { useMediaStore } from '../stores/mediaStore';
import { usePlaybackStore } from '../stores/playbackStore';
import { useTimelineStore } from '../stores/timelineStore';
import { formatBytes, formatTime } from '../lib/util';

export const ASSET_DRAG_TYPE = 'application/x-ai-video-editor-asset';

export default function MediaPanel() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const assets = useMediaStore((state) => state.assets);
  const importing = useMediaStore((state) => state.importing);
  const importFiles = useMediaStore((state) => state.importFiles);
  const removeAsset = useMediaStore((state) => state.removeAsset);

  const importFromList = (files: FileList | null) => {
    if (files?.length) void importFiles([...files]);
  };

  return (
    <div className="media-panel">
      <div
        className={`dropzone ${dragging ? 'dragover' : ''}`}
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          importFromList(event.dataTransfer.files);
        }}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="video/*,audio/*,image/*"
          hidden
          onChange={(event) => importFromList(event.target.files)}
        />
        <strong>{importing ? 'Importing...' : 'Import media'}</strong>
        <span>Drop video, audio, or image files</span>
      </div>

      <div className="asset-grid">
        {assets.map((asset) => (
          <AssetCard key={asset.id} asset={asset} onRemove={() => removeAsset(asset.id)} />
        ))}
      </div>
      {assets.length === 0 && <p className="empty-note">Imported clips will appear here.</p>}
    </div>
  );
}

function AssetCard({ asset, onRemove }: { asset: MediaAsset; onRemove: () => void }) {
  const addClipFromAsset = useTimelineStore((state) => state.addClipFromAsset);
  const currentTime = usePlaybackStore((state) => state.currentTime);

  const onDragStart = (event: DragEvent<HTMLDivElement>) => {
    event.dataTransfer.setData(ASSET_DRAG_TYPE, asset.id);
    event.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <div
      className="asset-card"
      draggable
      onDragStart={onDragStart}
      onDoubleClick={() => addClipFromAsset(asset, null, currentTime)}
      title="Double-click to add at playhead, or drag to timeline"
    >
      {asset.thumbnailUrl ? (
        <img className="asset-thumb" src={asset.thumbnailUrl} alt="" />
      ) : (
        <div className="asset-thumb placeholder">{asset.kind.toUpperCase()}</div>
      )}
      <div className="asset-info">
        <div className="asset-name">{asset.name}</div>
        <div className="asset-sub">
          {asset.kind} · {asset.kind === 'image' ? formatBytes(asset.size) : formatTime(asset.duration)}
        </div>
      </div>
      <button className="asset-remove" onClick={onRemove} aria-label={`Remove ${asset.name}`}>
        x
      </button>
    </div>
  );
}
