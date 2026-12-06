import { create } from "zustand";
import type { ProviderTrack } from "../../bridge/env";
import { trackFromProvider } from "./fromProvider";
import { mergeTracks } from "./merge";
import type { Track } from "./model";

type LikesStore = {
  ready: boolean;
  loading: boolean;
  /** 各平台「我喜欢」合并后的结果；未登录时为空。 */
  tracks: Track[];
  refresh: () => Promise<void>;
};

let seq = 0;

async function fetchOne(id: string): Promise<Track[]> {
  const api = window.aurora?.provider;
  if (!api) return [];
  try {
    const res = await api.call<ProviderTrack[]>(id, "likeList", []);
    return res.ok ? res.data.map(trackFromProvider) : [];
  } catch {
    return [];
  }
}

export const usePlatformLikes = create<LikesStore>((set) => ({
  ready: false,
  loading: false,
  tracks: [],

  refresh: async () => {
    const api = window.aurora?.provider;
    if (!api) return;
    const mine = ++seq;
    set({ loading: true });
    try {
      const caps = await api.caps();
      const ids = caps
        .filter((c) => c.enabled && c.capabilities.includes("likeList"))
        .map((c) => c.id);
      const rows = await Promise.all(ids.map(fetchOne));
      if (seq !== mine) return;
      set({ tracks: mergeTracks(rows.flat()), ready: true, loading: false });
    } catch {
      if (seq === mine) set({ ready: true, loading: false });
    }
  },
}));
