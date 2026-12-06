import type { ProviderTrack } from "../../bridge/env";
import { trackFromProvider } from "../library/fromProvider";
import type { Track } from "../library/model";

/**
 * 谁家能给「私人漫游」。
 * 网易云的 personal_fm 要登录才认「你的口味」，其他家没有等价接口，
 * 所以这里按优先级挑第一家能给的。
 */
const PREFERRED = ["netease", "qq", "kugou", "qishui"];

/** 网易云热歌榜。没登录时用它当「大众口味」，总比循环本地那几首强。 */
const HOT_TOPLIST = "3778678";

export type RoamFeed = {
  tracks: Track[];
  /** true = 真·按你的口味；false = 退到大众口味。 */
  personalized: boolean;
};

function shuffled<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export async function fetchRoam(limit = 30): Promise<RoamFeed> {
  const api = window.aurora?.provider;
  if (!api) return { tracks: [], personalized: false };

  const infos = await api.caps().catch(() => []);
  const usable = infos
    .filter((p) => p.capabilities.includes("privateFm") && p.enabled)
    .map((p) => p.id)
    .sort((a, b) => PREFERRED.indexOf(a) - PREFERRED.indexOf(b));

  for (const id of usable) {
    const res = await api.call<ProviderTrack[]>(id, "privateFm", [limit]).catch(() => null);
    const list = res?.ok ? res.data ?? [] : [];
    if (list.length > 0) {
      return { tracks: list.map(trackFromProvider), personalized: true };
    }
  }

  const hot = await api
    .call<ProviderTrack[]>("netease", "toplistTracks", [HOT_TOPLIST])
    .catch(() => null);
  const songs = hot?.ok ? hot.data ?? [] : [];
  if (songs.length > 0) {
    const tracks = shuffled(songs.map(trackFromProvider)).slice(0, Math.max(limit, 30));
    return { tracks, personalized: false };
  }
  return { tracks: [], personalized: false };
}
