import { create } from 'zustand';

interface PlaybackState {
  currentTime: number;
  playing: boolean;
  seekVersion: number;
  setPlaying: (playing: boolean) => void;
  toggle: () => void;
  seek: (time: number) => void;
  setClockTime: (time: number) => void;
}

export const usePlaybackStore = create<PlaybackState>((set) => ({
  currentTime: 0,
  playing: false,
  seekVersion: 0,
  setPlaying: (playing) => set({ playing }),
  toggle: () => set((state) => ({ playing: !state.playing })),
  seek: (time) =>
    set((state) => ({
      currentTime: Math.max(0, time),
      seekVersion: state.seekVersion + 1,
    })),
  setClockTime: (time) => set({ currentTime: Math.max(0, time) }),
}));
