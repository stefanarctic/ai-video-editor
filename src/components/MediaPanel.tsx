import { useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { useMediaStore } from '../stores/mediaStore';
import { useTimelineStore } from '../stores/timelineStore';
import { usePlaybackStore } from '../stores/playbackStore';
import { formatTime, formatBytes } from '../lib/util';
import type { MediaAsset } from '../types';

export const ASSET_DRAG_TYPE = 'application/x-asset-id';

export default function MediaPanel() {
  const assets = useMediaStore((s) => s.assets);
  const importing = useMediaStore((s) => s.importing);
  const importFiles = useMediaStore((s) => s.importFiles);
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragover, setDragover] = useState(false);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragover(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) void importFiles(files);
  };

  return (
    <div>
      <div
        className={`dropzone ${dragover ? 'dragover' : ''}`}
        onClick={() => fileInput.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragover(true); }}
        onDragLeave={() => setDragover(false)}
        onDrop={onDrop}
      >
        {importing ? 'Importing…' : 'Drop media here or click to import'}
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="video/*,audio/*,image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) void importFiles(files);
          e.target.value = '';
        }}
      />
      <div className="asset-grid">
        {assets.map((asset) => (
          <AssetCard key={asset.id} asset={asset} />
        ))}
      </div>
    </div>
  );
}

function AssetCard({ asset }: { asset: MediaAsset }) {
  const removeAsset = useMediaStore((s) => s.removeAsset);
  const addClipFromAsset = useTimelineStore((s) => s.addClipFromAsset);

  return (
    <div
      className="asset-card"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(ASSET_DRAG_TYPE, asset.id);
        e.dataTransfer.effectAllowed = 'copy';
      }}
      onDoubleClick={() => {
        addClipFromAsset(asset, null, usePlaybackStore.getState().currentTime);
      }}
      title={`${asset.name}\nDrag to timeline, or double-click to add at playhead`}
    >
      {asset.thumbnail ? (
        <img className="asset-thumb" src={asset.thumbnail} alt={asset.name} draggable={false} />
      ) : (
        <div className="asset-thumb-placeholder">{asset.type === 'audio' ? '🎵' : '🎞'}</div>
      )}
      {asset.ai && <span className="asset-ai-badge">AI</span>}
      <button
        className="asset-remove"
        onClick={(e) => { e.stopPropagation(); removeAsset(asset.id); }}
        title="Remove asset"
      >
        ✕
      </button>
      <div className="asset-meta">
        <div className="asset-name">{asset.name}</div>
        <div className="asset-sub">
          <span>{asset.type === 'image' ? 'Image' : formatTime(asset.duration)}</span>
          <span>{formatBytes(asset.file.size)}</span>
        </div>
      </div>
    </div>
  );
}
