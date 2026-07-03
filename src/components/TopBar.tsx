import { useState } from 'react';
import { useProjectStore } from '../stores/projectStore';
import { useTimelineStore } from '../stores/timelineStore';
import { usePlaybackStore } from '../stores/playbackStore';
import { formatTimecode } from '../lib/util';
import ExportDialog from './ExportDialog';

export default function TopBar() {
  const name = useProjectStore((s) => s.name);
  const setName = useProjectStore((s) => s.setName);
  const fps = useProjectStore((s) => s.fps);
  const currentTime = usePlaybackStore((s) => s.currentTime);
  const canUndo = useTimelineStore((s) => s.past.length > 0);
  const canRedo = useTimelineStore((s) => s.future.length > 0);
  const undo = useTimelineStore((s) => s.undo);
  const redo = useTimelineStore((s) => s.redo);
  const [exportOpen, setExportOpen] = useState(false);

  return (
    <header className="topbar">
      <span className="logo">◆ AI Video Editor</span>
      <input
        className="project-name"
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        title="Project name"
      />
      <button className="icon-btn" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">
        ↩ Undo
      </button>
      <button className="icon-btn" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Y)">
        ↪ Redo
      </button>
      <div className="spacer" />
      <span className="timecode">{formatTimecode(currentTime, fps)}</span>
      <button className="primary" onClick={() => setExportOpen(true)}>
        Export
      </button>
      {exportOpen && <ExportDialog onClose={() => setExportOpen(false)} />}
    </header>
  );
}
