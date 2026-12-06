import type { Album, Artist, Playlist, SourceId, Track } from "./model";

/**
 * 多平台合一。
 *
 * 判断「同一首」不能只看 id（每家 id 都不一样），也不能只比歌名（现场版、伴奏版会撞）。
 * 这里用「归一后的歌名 + 第一艺人」当键：各家对同一首歌的叫法基本一致，
 * 而艺人串里常带合唱者，取第一个就够稳。
 */
const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[()（）\[\]【】·・.,'"!?，。！？、\-—_]/g, "");

const firstArtist = (s: string): string => s.split(/[/、&]|feat\./i)[0] ?? s;

const SOURCE_ORDER: SourceId[] = ["netease", "qq", "kugou", "qishui", "bilibili", "local"];

const sortSources = (list: SourceId[]): SourceId[] =>
  [...new Set(list)].sort((a, b) => SOURCE_ORDER.indexOf(a) - SOURCE_ORDER.indexOf(b));

const nativeOf = (t: Track): string =>
  t.nativeId ?? (t.id.includes(":") ? t.id.slice(t.id.indexOf(":") + 1) : "");

/**
 * 把同一首歌的多个平台版本并成一行。
 *
 * 主记录保留「信息更全」的那个：有封面优先，其次时长更长。
 * 其余平台的 nativeId 收进 alts，播放时按设置里的音源优先级挑。
 */
export function mergeTracks(list: Track[]): Track[] {
  const bucket = new Map<string, Track>();

  for (const t of list) {
    const key = norm(t.title) + "|" + norm(firstArtist(t.artist));
    const nativeId = nativeOf(t);
    const hit = bucket.get(key);

    if (!hit) {
      bucket.set(key, {
        ...t,
        sources: [t.source],
        alts: nativeId ? [{ provider: t.source, nativeId }] : [],
      });
      continue;
    }

    /* 主记录换成信息更全的那个，但已收集的来源与 alt 要留住 */
    const better = (!hit.cover && t.cover) || (Boolean(hit.cover) === Boolean(t.cover) && t.duration > hit.duration);
    if (better) {
      const sources = hit.sources ?? [hit.source];
      const alts = hit.alts ?? [];
      Object.assign(hit, t);
      hit.sources = sources;
      hit.alts = alts;
    }

    hit.sources = sortSources([...(hit.sources ?? []), t.source]);
    if (nativeId && !(hit.alts ?? []).some((a) => a.provider === t.source)) {
      hit.alts = [...(hit.alts ?? []), { provider: t.source, nativeId }];
    }
  }

  return [...bucket.values()];
}

/** 同名歌手合并（「周杰伦」在各家是同一个人）。 */
export function mergeArtists(list: Artist[]): Artist[] {
  const bucket = new Map<string, Artist>();
  for (const a of list) {
    const key = norm(a.name);
    const hit = bucket.get(key);
    if (!hit) {
      bucket.set(key, { ...a, sources: [a.source] });
      continue;
    }
    hit.sources = sortSources([...(hit.sources ?? []), a.source]);
    /* 歌曲数取各家最大：某家只有一部分版权，数字偏小很正常 */
    hit.count = Math.max(hit.count, a.count);
    if (!hit.cover && a.cover) hit.cover = a.cover;
  }
  return [...bucket.values()];
}

/** 同名 + 同艺人的专辑合并。 */
export function mergeAlbums(list: Album[]): Album[] {
  const bucket = new Map<string, Album>();
  for (const a of list) {
    const key = norm(a.name) + "|" + norm(firstArtist(a.artist));
    const hit = bucket.get(key);
    if (!hit) {
      bucket.set(key, { ...a, sources: [a.source] });
      continue;
    }
    hit.sources = sortSources([...(hit.sources ?? []), a.source]);
    if (!hit.cover && a.cover) hit.cover = a.cover;
  }
  return [...bucket.values()];
}

/** 同名歌单合并（同一张官方歌单在多家都会上架）。 */
export function mergePlaylists(list: Playlist[]): Playlist[] {
  const bucket = new Map<string, Playlist>();
  for (const p of list) {
    const key = norm(p.name);
    const hit = bucket.get(key);
    if (!hit) {
      bucket.set(key, { ...p, sources: [p.source] });
      continue;
    }
    hit.sources = sortSources([...(hit.sources ?? []), p.source]);
    if (!hit.cover && p.cover) hit.cover = p.cover;
  }
  return [...bucket.values()];
}
