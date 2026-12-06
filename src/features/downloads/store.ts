import { create } from "zustand";
import type { DownloadRow } from "../../bridge/env";

interface DownloadStore {
  rows: DownloadRow[];
  ready: boolean;
  init(): void;
  start(track: { id: string; provider: string; nativeId: string; title: string; artist: string }): void;
  remove(key: string): void;
}

/**
 * 下载队列的状态镜像。真正的搬运在主进程，这里只跟着 download:state 更新界面。
 */
export const useDownloads = create<DownloadStore>((set) => ({
  rows: [],
  ready: false,

  init: () => {
    const api = window.aurora?.download;
    if (!api || useDownloads.getState().ready) return;
    set({ ready: true });
    void api.list().then((rows) => set({ rows }));
    api.onState((rows) => set({ rows }));
  },

  start: (track) => {
    void window.aurora?.download.start({
      key: track.id,
      provider: track.provider,
      nativeId: track.nativeId,
      title: track.title,
      artist: track.artist,
    });
  },

  remove: (key) => {
    void window.aurora?.download.remove(key);
  },
}));
