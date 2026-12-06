import { create } from "zustand";
import type { WallpaperConfig, WallpaperItem, WallpaperState } from "../../bridge/env";

const bridge = () => window.aurora?.wallpaper;

type WallpaperStore = {
  ready: boolean;
  config: WallpaperConfig;
  items: WallpaperItem[];
  init: () => Promise<void>;
  refresh: () => Promise<void>;
  apply: (next: WallpaperState) => void;
  addDir: () => Promise<void>;
  removeDir: (dir: string) => Promise<void>;
  setActive: (id: string | null) => Promise<void>;
  setStyle: (style: { dim?: number; blur?: number }) => Promise<void>;
  active: () => WallpaperItem | undefined;
};

export const useWallpaper = create<WallpaperStore>((set, get) => ({
  ready: false,
  config: { dirs: [], activeId: null, dim: 42, blur: 0 },
  items: [],

  apply: (next) => set({ config: next.config, items: next.items, ready: true }),

  init: async () => {
    const api = bridge();
    if (!api) return;
    set({ ready: true, ...(await api.state()) });
  },

  refresh: async () => {
    const api = bridge();
    if (api) get().apply(await api.refresh());
  },

  addDir: async () => {
    const api = bridge();
    if (api) get().apply(await api.addDir());
  },

  removeDir: async (dir) => {
    const api = bridge();
    if (api) get().apply(await api.removeDir(dir));
  },

  setActive: async (id) => {
    const api = bridge();
    if (api) get().apply(await api.setActive(id));
  },

  setStyle: async (style) => {
    const api = bridge();
    if (api) get().apply(await api.setStyle(style));
  },

  active: () => {
    const { items, config } = get();
    return items.find((i) => i.id === config.activeId);
  },
}));
