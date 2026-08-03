import { useState } from 'react';
import type { ExportProgress } from '../lib/export/exporter';
import { downloadBlob, exportTimeline, suggestedExportDuration } from '../lib/export/exporter';
import { useProjectStore } from '../stores/projectStore';
import { useTimelineStore } from '../stores/timelineStore';

export default function ExportDialog({ onClose }: { onClose: () => void }) {
  const tracks = useTimelineStore((state) => state.tracks);
  const project = useProjectStore();
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const startExport = async () => {
    setBusy(true);
    setError('');
    try {
      const duration = suggestedExportDuration(tracks);
      const blob = await exportTimeline(tracks, project, duration, setProgress);
      downloadBlob(blob, `${project.name || 'export'}.mp4`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal">
        <h2>Export MP4</h2>
        <p className="empty-note">
          Renders the timeline with the rebuilt compositor and deterministic audio mixer.
        </p>
        <div className="export-summary">
          {project.width}x{project.height} · {project.fps} fps · {suggestedExportDuration(tracks).toFixed(1)}s
        </div>
        {progress && (
          <div className="progress">
            <div>{progress.phase}</div>
            <div className="progress-bar">
              <span style={{ width: `${Math.round(progress.progress * 100)}%` }} />
            </div>
          </div>
        )}
        {error && <div className="error-box">{error}</div>}
        <div className="modal-actions">
          <button onClick={onClose} disabled={busy}>Cancel</button>
          <button className="primary" onClick={() => void startExport()} disabled={busy}>
            {busy ? 'Exporting...' : 'Export'}
          </button>
        </div>
      </div>
    </div>
  );
}
