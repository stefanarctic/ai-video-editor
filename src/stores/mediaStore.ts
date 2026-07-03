import { create } from 'zustand';
import type { MediaAsset } from '../types';
import { mediaEngine } from '../lib/mediaEngine';

interface MediaState {
  assets: MediaAsset[];
  importing: boolean;
  importFiles: (files: File[]) => Promise<MediaAsset[]>;
  addAsset: (asset: MediaAsset) => void;
  removeAsset: (id: string) => void;
}

export const useMediaStore = create<MediaState>((set) => ({
  assets: [],
  importing: false,

  importFiles: async (files) => {
    set({ importing: true });
    const imported: MediaAsset[] = [];
    try {
      for (const file of files) {
        try {
          const asset = await mediaEngine.importFile(file);
          imported.push(asset);
        } catch (err) {
          console.error(`Failed to import ${file.name}:`, err);
        }
      }
      set((s) => ({ assets: [...s.assets, ...imported] }));
    } finally {
      set({ importing: false });
    }
    return imported;
  },

  addAsset: (asset) => set((s) => ({ assets: [...s.assets, asset] })),

  removeAsset: (id) => {
    mediaEngine.dispose(id);
    set((s) => ({ assets: s.assets.filter((a) => a.id !== id) }));
  },
}));
