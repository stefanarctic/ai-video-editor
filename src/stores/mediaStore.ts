import { create } from 'zustand';
import type { AiProvenance, MediaAsset } from '../types';
import { mediaRuntime } from '../lib/media/mediaRuntime';

interface MediaState {
  assets: MediaAsset[];
  importing: boolean;
  error: string | null;
  importFiles: (files: File[]) => Promise<MediaAsset[]>;
  addAsset: (asset: MediaAsset) => void;
  addGeneratedBlob: (blob: Blob, name: string, ai: AiProvenance) => Promise<MediaAsset>;
  removeAsset: (assetId: string) => void;
}

export const useMediaStore = create<MediaState>((set, get) => ({
  assets: [],
  importing: false,
  error: null,

  importFiles: async (files) => {
    set({ importing: true, error: null });
    const imported: MediaAsset[] = [];
    try {
      for (const file of files) {
        try {
          imported.push(await mediaRuntime.importFile(file));
        } catch (error) {
          console.error(`Failed to import ${file.name}`, error);
        }
      }
      set((state) => ({ assets: [...state.assets, ...imported] }));
      return imported;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : String(error) });
      return imported;
    } finally {
      set({ importing: false });
    }
  },

  addAsset: (asset) => set((state) => ({ assets: [...state.assets, asset] })),

  addGeneratedBlob: async (blob, name, ai) => {
    const asset = await mediaRuntime.addGeneratedBlob(blob, name, ai);
    get().addAsset(asset);
    return asset;
  },

  removeAsset: (assetId) => {
    mediaRuntime.dispose(assetId);
    set((state) => ({ assets: state.assets.filter((asset) => asset.id !== assetId) }));
  },
}));
