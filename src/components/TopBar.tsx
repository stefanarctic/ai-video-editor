import { useState } from 'react';
import { usePlaybackStore } from '../stores/playbackStore';
import { useProjectStore } from '../stores/projectStore';
import { useTimelineStore } from '../stores/timelineStore';
import { formatTimecode } from '../lib/util';
import ExportDialog from './ExportDialog';

export default function TopBar() {
  const [exportOpen, setExportOpen] = useState(false);
  const name = useProjectStore((state) => state.name);
  const fps = useProjectStore((state) => state.fps);
  const setName = useProjectStore((state) => state.setName);
  const currentTime = usePlaybackStore((state) => state.currentTime);
  const duration = useTimelineStore((state) => state.totalDuration());

  return (
    <header className="topbar">
      <div className="logo">AI Video Editor</div>
      <input className="project-name" value={name} onChange={(event) => setName(event.target.value)} />
      <div className="topbar-spacer" />
      <div className="timecode">
        {formatTimecode(currentTime, fps)} / {formatTimecode(duration, fps)}
      </div>
      <button onClick={() => setExportOpen(true)} disabled={duration <= 0}>
        Export
      </button>
      {exportOpen && <ExportDialog onClose={() => setExportOpen(false)} />}
    </header>
  );
}
