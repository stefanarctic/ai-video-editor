import { useEffect } from 'react';
import TopBar from './components/TopBar';
import SidePanel from './components/SidePanel';
import PreviewPanel from './components/PreviewPanel';
import Inspector from './components/Inspector';
import Timeline from './components/Timeline';
import { useTimelineStore } from './stores/timelineStore';
import { usePlaybackStore } from './stores/playbackStore';

export default function App() {
  useGlobalShortcuts();

  return (
    <div className="app">
      <TopBar />
      <div className="app-main">
        <SidePanel />
        <PreviewPanel />
        <Inspector />
      </div>
      <Timeline />
    </div>
  );
}

function useGlobalShortcuts() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        return;
      }
      const tl = useTimelineStore.getState();
      const pb = usePlaybackStore.getState();

      if (e.code === 'Space') {
        e.preventDefault();
        pb.setPlaying(!pb.playing);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (tl.selectedClipId) tl.deleteClip(tl.selectedClipId);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        tl.undo();
      } else if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z')
      ) {
        e.preventDefault();
        tl.redo();
      } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey) {
        if (tl.selectedClipId) tl.splitClipAt(tl.selectedClipId, pb.currentTime);
      } else if (e.key === 'Home') {
        pb.setCurrentTime(0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
