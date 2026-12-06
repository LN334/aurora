import { bilibiliSearch, bilibiliStreamUrl } from "../bilibili/client";
import type { BilibiliQuality, BilibiliVideo } from "../bilibili/types";
import { cacheKey, cachedUrl, warmCache } from "../cache/warm";
import { loadSettings } from "../settings";
import { trackId, type Provider, type Stream, type Track } from "./types";

/**
 * B 站。
 *
 * 只声明 `search` 与 `stream`：B 站没有歌单/专辑/艺人/榜单这些概念，能做的就是
 * 搜视频、取它的音频轨。缺省方法由 registry 统一回 `unsupported`，按钮因此可以
 * 直接不画，而不是点下去报错。
 *
 * 一条结果是一个视频：`artists` 取 UP 主，`album` 留空（视频没有专辑），
 * 时长与封面来自搜索结果，播放时再读一次 `view` 拿 cid。
 */

const BILIBILI_QUALITIES: readonly BilibiliQuality[] = [
  "standard",
  "higher",
  "exhigh",
  "lossless",
  "hires",
];

function bilibiliQuality(): BilibiliQuality {
  const stored = loadSettings().quality;
  return BILIBILI_QUALITIES.includes(stored as BilibiliQuality)
    ? (stored as BilibiliQuality)
    : "exhigh";
}

function toTrack(video: BilibiliVideo): Track {
  return {
    id: trackId("bilibili", String(video.aid)),
    provider: "bilibili",
    nativeId: String(video.aid),
    title: video.title,
    artists: video.author ? [video.author] : [],
    album: "",
    albumId: null,
    duration: video.duration,
    cover: video.cover,
    fee: 0,
    artistId: null,
  };
}

export const bilibiliProvider: Provider = {
  id: "bilibili",
  label: "B 站",
  accent: "#fb7299",
  capabilities: ["search", "stream"],

  async search(query, limit = 30, type) {
    /* 视频没有专辑与艺人结果；要这两类就回空，让上层画「暂无」。 */
    if (type === "album" || type === "artist") {
      return { songs: [], albums: [], artists: [] };
    }
    const videos = await bilibiliSearch(query, limit);
    return { songs: videos.map(toTrack), albums: [], artists: [] };
  },

  async stream(nativeId): Promise<Stream> {
    /* 落过盘的先播本地：地址带时效签名，缓存过的就不必再问一次。 */
    const key = cacheKey("bilibili", nativeId);
    const hit = await cachedUrl(key);
    if (hit) return { url: hit, bitrate: 0, level: "缓存", trial: false, expiresAt: null };

    const result = await bilibiliStreamUrl(Number(nativeId), bilibiliQuality());
    if (!result.ok) throw new Error(result.message ?? "B 站取流失败");
    warmCache(key, result.stream.url);
    return {
      url: result.stream.url,
      bitrate: result.stream.br,
      level: result.stream.level,
      trial: result.stream.trial,
      expiresAt: null,
    };
  },
};
