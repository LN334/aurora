import type { ProviderId } from "../../bridge/env";

export type RankedTrack = {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  source: ProviderId;
  cover: string | null;
  /** 同一首歌在各平台榜单里的名次，如「网易云 2 · QQ 1」 */
  marks?: string;
};

/** 用户排第一的平台权重 1，往后依次衰减 */
export const WEIGHT_BY_POSITION = [1, 0.8, 0.65, 0.5];

/** 进综合榜的一行：nativeId 用来拼可播的曲目 id，cover 用来出图 */
export type MergeTrackInput = {
  nativeId: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  cover?: string | null;
};

export type MergeList = {
  provider: ProviderId;
  /** 已按名次从高到低排好 */
  tracks: MergeTrackInput[];
};

export type MergeOptions = {
  /** 每家只取前多少名 */
  depth?: number;
  /** 至少上几家榜才进综合榜 */
  minPlatforms?: number;
  /** 平台优先级，来自设置页，可为任意 provider id 串 */
  order: string[];
};

type Acc = {
  title: string;
  artist: string;
  album: string;
  duration: number;
  cover: string | null;
  score: number;
  /** 名次最好的那一家，综合榜就用它的 id 去取流 */
  best: { provider: ProviderId; nativeId: string; rank: number };
  hits: { provider: ProviderId; rank: number }[];
};

const normalize = (title: string) => title.trim().toLowerCase().replace(/\s+/g, "");
const keyOf = (t: { title: string; artist: string }) =>
  normalize(t.title) + "|" + normalize(t.artist.split(/[/、·]/)[0] ?? t.artist);

export const LABEL_OF: Record<string, string> = {
  netease: "网易云",
  qq: "QQ",
  kugou: "酷狗",
  qishui: "汽水",
  bilibili: "B 站",
};

/**
 * 各家榜单合成一个综合榜：每家取前 depth 名，第 r 名得 depth + 1 - r 分，
 * 乘该平台的用户权重，缺榜为 0；只上一家的不进榜（避免单平台霸榜绑架）。
 */
export function mergeRanking(lists: MergeList[], opts: MergeOptions): RankedTrack[] {
  const depth = opts.depth ?? 50;
  const minPlatforms = opts.minPlatforms ?? 2;
  const weight = new Map<string, number>();
  opts.order.forEach((id, i) => weight.set(id, WEIGHT_BY_POSITION[i] ?? 0.4));

  const acc = new Map<string, Acc>();

  for (const list of lists) {
    const w = weight.get(list.provider) ?? 0.4;
    list.tracks.slice(0, depth).forEach((t, i) => {
      const rank = i + 1;
      const k = keyOf(t);
      const hit = acc.get(k);
      if (hit) {
        /* 同一家同一个榜里偶尔会重复收同一首（不同条目），一家只算一次，否则白送分 */
        const dup = hit.hits.some((h) => h.provider === list.provider);
        if (!dup) {
          hit.score += (depth + 1 - rank) * w;
          hit.hits.push({ provider: list.provider, rank });
        }
        if (rank < hit.best.rank) hit.best = { provider: list.provider, nativeId: t.nativeId, rank };
        if (!hit.cover && t.cover) hit.cover = t.cover;
      } else {
        acc.set(k, {
          title: t.title,
          artist: t.artist,
          album: t.album,
          duration: t.duration,
          cover: t.cover ?? null,
          score: (depth + 1 - rank) * w,
          best: { provider: list.provider, nativeId: t.nativeId, rank },
          hits: [{ provider: list.provider, rank }],
        });
      }
    });
  }

  return [...acc.values()]
    .filter((x) => x.hits.length >= minPlatforms)
    .sort((a, b) => b.score - a.score)
    .map((x) => {
      const hits = [...x.hits].sort((a, b) => a.rank - b.rank);
      return {
        id: x.best.provider + ":" + x.best.nativeId,
        title: x.title,
        artist: x.artist,
        album: x.album,
        duration: x.duration,
        source: x.best.provider,
        cover: x.cover,
        marks: hits.map((h) => LABEL_OF[h.provider] + " " + h.rank).join(" · "),
      };
    });
}
