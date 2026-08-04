import { create } from 'zustand';
import type { ProjectSettings } from '../types';

interface ProjectState extends ProjectSettings {
  setName: (name: string) => void;
  setFormat: (format: Pick<ProjectSettings, 'width' | 'height' | 'fps'>) => void;
  load: (settings: ProjectSettings) => void;
}

export const useProjectStore = create<ProjectState>((set) => ({
  name: 'Untitled AI Video',
  width: 1920,
  height: 1080,
  fps: 30,
  setName: (name) => set({ name }),
  setFormat: (format) => set(format),
  load: (settings) => set(settings),
}));
