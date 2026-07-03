import { create } from 'zustand';
import type { ProjectSettings } from '../types';

interface ProjectState extends ProjectSettings {
  setName: (name: string) => void;
  setResolution: (width: number, height: number) => void;
  setFps: (fps: number) => void;
}

export const useProjectStore = create<ProjectState>((set) => ({
  name: 'Untitled Project',
  width: 1920,
  height: 1080,
  fps: 30,
  setName: (name) => set({ name }),
  setResolution: (width, height) => set({ width, height }),
  setFps: (fps) => set({ fps }),
}));
