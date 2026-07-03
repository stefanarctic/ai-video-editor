import { useState } from 'react';
import { useTimelineStore } from '../stores/timelineStore';
import { useProjectStore } from '../stores/projectStore';
import { exportProject, downloadBlob, suggestedExportDuration } from '../lib/exporter';
import type { ExportProgress } from '../lib/exporter';

const RESOLUTIONS = [
  { label: '1080p (1920×1080)', width: 1920, height: 1080 },
  { label: '720p (1280×720)', width: 1280, height: 720 },
  { label: 'Vertical (1080×1920)', width: 1080, height: 1920 },
  { label: 'Square (1080×1080)', width: 1080, height: 1080 },
];

export default function ExportDialog({ onClose }: { onClose: () => void }) {
  const project = useProjectStore();
  const [resIndex, setResIndex] = useState(() =>
    Math.max(0, RESOLUTIONS.findIndex((r) => r.width === project.width && r.height === project.height)),
  );
  const [fps, setFps] = useState(project.fps);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  const run = async () => {
    setExporting(true);
    setError('');
    try {
      const tracks = useTimelineStore.getState().tracks;
      const duration = suggestedExportDuration(tracks);
      const res = RESOLUTIONS[resIndex];
      const blob = await exportProject(
        tracks,
        { ...project, width: res.width, height: res.height, fps },
        duration,
        setProgress,
      );
      downloadBlob(blob, `${project.name.replace(/[^\w\- ]+/g, '') || 'export'}.mp4`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setProgress(null);
    } finally {
      setExporting(false);
    }
  };

  const phaseLabel =
    progress?.phase === 'audio' ? 'Mixing audio' :
    progress?.phase === 'video' ? 'Rendering video' :
    progress?.phase === 'finalizing' ? 'Finalizing file' : '';

  return (
    <div className="modal-backdrop" onClick={exporting ? undefined : onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Export MP4</h2>

        <div className="field">
          <label>Resolution</label>
          <select
            value={resIndex}
            disabled={exporting}
            onChange={(e) => setResIndex(Number(e.target.value))}
          >
            {RESOLUTIONS.map((r, i) => (
              <option key={r.label} value={i}>{r.label}</option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>Frame rate</label>
          <select value={fps} disabled={exporting} onChange={(e) => setFps(Number(e.target.value))}>
            <option value={24}>24 fps</option>
            <option value={30}>30 fps</option>
            <option value={60}>60 fps</option>
          </select>
        </div>

        {progress && (
          <>
            <div className="progress-bar">
              <div style={{ width: `${Math.round(progress.progress * 100)}%` }} />
            </div>
            <div className="export-status">
              {phaseLabel}… {Math.round(progress.progress * 100)}%
            </div>
          </>
        )}
        {error && <div className="export-error">{error}</div>}

        <div className="modal-actions">
          <button onClick={onClose} disabled={exporting}>Cancel</button>
          <button className="primary" onClick={() => void run()} disabled={exporting}>
            {exporting ? 'Exporting…' : 'Export'}
          </button>
        </div>
      </div>
    </div>
  );
}
