import { useEffect } from 'react';
import TopBar from './components/TopBar';
import SidePanel from './components/SidePanel';
import PreviewPanel from './components/PreviewPanel';
import Inspector from './components/Inspector';
import Timeline from './components/Timeline';
import { loadProjectFromStorage, startProjectAutosave } from './lib/projectPersistence';
import { useMediaStore } from './stores/mediaStore';
import { usePlaybackStore } from './stores/playbackStore';
import { useTimelineStore } from './stores/timelineStore';

export default function App() {
  useDisablePageZoom();
  useGlobalShortcuts();
  useProjectPersistence();

  return (
    <div className="app">
      <TopBar />
      <main className="app-main">
        <SidePanel />
        <PreviewPanel />
        <Inspector />
      </main>
      <Timeline />
    </div>
  );
}

function useProjectPersistence(): void {
  useEffect(() => {
    let cancelled = false;
    let stopAutosave: (() => void) | undefined;

    async function boot() {
      await useMediaStore.getState().hydrate();
      if (cancelled) return;
      loadProjectFromStorage();
      stopAutosave = startProjectAutosave();
    }

    void boot();
    return () => {
      cancelled = true;
      stopAutosave?.();
    };
  }, []);
}

function useDisablePageZoom(): void {
  useEffect(() => {
    const preventZoom = (event: Event) => {
      event.preventDefault();
    };

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) preventZoom(event);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;

      const key = event.key.toLowerCase();
      if (key === '+' || key === '=' || key === '-' || key === '_' || key === '0') preventZoom(event);
    };

    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length > 1) preventZoom(event);
    };

    const options: AddEventListenerOptions = { capture: true, passive: false };

    window.addEventListener('wheel', onWheel, options);
    document.addEventListener('wheel', onWheel, options);
    window.addEventListener('keydown', onKeyDown, options);
    document.addEventListener('keydown', onKeyDown, options);
    window.addEventListener('touchmove', onTouchMove, options);
    document.addEventListener('touchmove', onTouchMove, options);
    window.addEventListener('gesturestart', preventZoom, options);
    window.addEventListener('gesturechange', preventZoom, options);
    window.addEventListener('gestureend', preventZoom, options);

    return () => {
      window.removeEventListener('wheel', onWheel, { capture: true });
      document.removeEventListener('wheel', onWheel, { capture: true });
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      document.removeEventListener('keydown', onKeyDown, { capture: true });
      window.removeEventListener('touchmove', onTouchMove, { capture: true });
      document.removeEventListener('touchmove', onTouchMove, { capture: true });
      window.removeEventListener('gesturestart', preventZoom, { capture: true });
      window.removeEventListener('gesturechange', preventZoom, { capture: true });
      window.removeEventListener('gestureend', preventZoom, { capture: true });
    };
  }, []);
}

function useGlobalShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;

      const playback = usePlaybackStore.getState();
      const timeline = useTimelineStore.getState();

      if (event.code === 'Space') {
        event.preventDefault();
        playback.toggle();
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        if (timeline.selectedClipId) timeline.deleteClip(timeline.selectedClipId);
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.shiftKey) {
        event.preventDefault();
        timeline.undo();
      } else if (
        ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') ||
        ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'z')
      ) {
        event.preventDefault();
        timeline.redo();
      } else if (event.key.toLowerCase() === 's' && !event.ctrlKey && !event.metaKey) {
        if (timeline.selectedClipId) timeline.splitClipAt(timeline.selectedClipId, playback.currentTime);
      } else if (event.key === 'Home') {
        playback.seek(0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
