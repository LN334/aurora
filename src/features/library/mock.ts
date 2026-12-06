import type { Album, Artist, Playlist, Track } from "./model";

const t = (
  id: string,
  title: string,
  artist: string,
  album: string,
  duration: number,
  source: Track["source"],
): Track => ({ id, title, artist, album, duration, source });

export const likedTracks: Track[] = [
  t("l1", "夜空中最亮的星", "逃跑计划", "世界", 227, "netease"),
  t("l2", "平凡之路", "朴树", "猎户星座", 308, "netease"),
  t("l3", "晴天", "周杰伦", "叶惠美", 269, "qq"),
  t("l4", "Melodrama", "Lorde", "Melodrama", 214, "netease"),
  t("l5", "Random Access Memories", "Daft Punk", "RAM", 362, "qq"),
  t("l6", "春之雪", "青葉市子", "浅き夢のまにまに", 251, "netease"),
  t("l7", "冬眠", "司南", "冬眠", 243, "kugou"),
  t("l8", "pluto projector", "Rex Orange County", "Pony", 217, "qq"),
  t("l9", "大风吹", "王赫野", "大风吹", 195, "qishui"),
  t("l10", "Midnight City", "M83", "Hurry Up, We're Dreaming", 244, "netease"),
  t("l11", "山海", "草东没有派对", "丑奴儿", 244, "netease"),
  t("l12", "无人之岛", "任然", "无人之岛", 233, "qq"),
];

export const recentTracks: Track[] = [
  t("r1", "世界", "逃跑计划", "世界", 291, "netease"),
  t("r2", "范特西", "周杰伦", "范特西", 247, "qq"),
  t("r3", "Melodrama", "Lorde", "Melodrama", 214, "netease"),
  t("r4", "春之雪", "青葉市子", "浅き夢のまにまに", 251, "netease"),
  t("r5", "Random Access Memories", "Daft Punk", "RAM", 362, "qq"),
  t("r6", "冬眠", "司南", "冬眠", 243, "kugou"),
  t("r7", "Say So", "Doja Cat", "Hot Pink", 238, "qishui"),
  t("r8", "happier", "Olivia Rodrigo", "SOUR", 176, "qq"),
  t("r9", "晚风心里吹", "阿悠悠", "晚风心里吹", 198, "kugou"),
  t("r10", "霓虹甜心", "马赛克", "霓虹甜心", 226, "netease"),
];

export const playlists: Playlist[] = [
  { id: "p1", name: "深夜 City Pop", creator: "山下达郎 / 竹内玛莉亚", count: 42, source: "netease" },
  { id: "p2", name: "电影感前奏", creator: "6 首", count: 6, source: "qq" },
  { id: "p3", name: "每天一首冷门好歌", creator: "30 首", count: 30, source: "netease" },
  { id: "p4", name: "合成器浪潮", creator: "The Midnight", count: 58, source: "qq" },
  { id: "p5", name: "午后咖啡馆", creator: "42 首", count: 42, source: "kugou" },
  { id: "p6", name: "开车专用", creator: "58 首", count: 58, source: "qishui" },
  { id: "p7", name: "雨天与钢琴", creator: "26 首", count: 26, source: "netease" },
  { id: "p8", name: "City Pop 黄金年代", creator: "18 首", count: 18, source: "netease" },
];

export const albums: Album[] = [
  { id: "a1", name: "世界", artist: "逃跑计划", year: 2014, source: "netease" },
  { id: "a2", name: "范特西", artist: "周杰伦", year: 2001, source: "qq" },
  { id: "a3", name: "Melodrama", artist: "Lorde", year: 2017, source: "netease" },
  { id: "a4", name: "Random Access Memories", artist: "Daft Punk", year: 2013, source: "qq" },
  { id: "a5", name: "春之雪", artist: "青葉市子", year: 2019, source: "netease" },
  { id: "a6", name: "冬眠", artist: "司南", year: 2020, source: "kugou" },
  { id: "a7", name: "丑奴儿", artist: "草东没有派对", year: 2016, source: "netease" },
  { id: "a8", name: "Hot Pink", artist: "Doja Cat", year: 2019, source: "qishui" },
];

export const artists: Artist[] = [
  { id: "ar1", name: "周杰伦", count: 186, source: "qq" },
  { id: "ar2", name: "逃跑计划", count: 42, source: "netease" },
  { id: "ar3", name: "Lorde", count: 28, source: "netease" },
  { id: "ar4", name: "Daft Punk", count: 64, source: "qq" },
  { id: "ar5", name: "草东没有派对", count: 31, source: "netease" },
  { id: "ar6", name: "司南", count: 27, source: "kugou" },
  { id: "ar7", name: "马赛克", count: 39, source: "netease" },
  { id: "ar8", name: "青葉市子", count: 22, source: "netease" },
];

export const roamQueue: Track[] = [
  t("f1", "City Lights", "Sam Wills", "City Lights", 218, "netease"),
  t("f2", "Something About You", "Hayden James", "Between Us", 224, "qq"),
  t("f3", "Slow Dancing in the Dark", "Joji", "BALLADS 1", 208, "netease"),
  t("f4", "Ocean Eyes", "Billie Eilish", "dont smile at me", 200, "qq"),
  t("f5", "夕阳之歌", "梅艳芳", "夕阳之歌", 244, "kugou"),
];

export { nowPlaying } from "../home/mock";
