import { create } from 'zustand';

interface PlaybackState {
  currentTime: number;
  playing: boolean;
  setCurrentTime: (t: number) => void;
  setPlaying: (playing: boolean) => void;
}

export const usePlaybackStore = create<PlaybackState>((set) => ({
  currentTime: 0,
  playing: false,
  setCurrentTime: (t) => set({ currentTime: Math.max(0, t) }),
  setPlaying: (playing) => set({ playing }),
}));
