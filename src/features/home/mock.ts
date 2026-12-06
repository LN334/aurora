export const nowPlaying = {
  title: "夜空中最亮的星",
  artist: "逃跑计划",
  album: "世界",
  source: "网易云",
};

export type ShelfItem = { title: string; sub: string };

export const continueRow: ShelfItem[] = [
  { title: "我喜欢的音乐", sub: "128 首" },
  { title: "最近播放", sub: "36 首" },
  { title: "收藏的歌单", sub: "12 个" },
  { title: "关注艺人", sub: "28 位" },
];

export const forYou: ShelfItem[] = [
  { title: "深夜 City Pop", sub: "歌单 · 山下达郎 / 竹内玛莉亚" },
  { title: "电影感前奏", sub: "歌单 · 6 首" },
  { title: "每天一首冷门好歌", sub: "歌单 · 30 首" },
  { title: "合成器浪潮", sub: "歌单 · The Midnight" },
  { title: "午后咖啡馆", sub: "歌单 · 42 首" },
  { title: "开车专用", sub: "歌单 · 58 首" },
];

export const albumShelf: ShelfItem[] = [
  { title: "Rumours", sub: "Fleetwood Mac · 1977" },
  { title: "范特西", sub: "周杰伦 · 2001" },
  { title: "Melodrama", sub: "Lorde · 2017" },
  { title: "Random Access Memories", sub: "Daft Punk · 2013" },
  { title: "春之雪", sub: "青葉市子 · 2020" },
  { title: "After Hours", sub: "The Weeknd · 2020" },
];

export const newSongs: ShelfItem[] = [
  { title: "冬眠", sub: "司南 · 网易云" },
  { title: "Paint The Town Red", sub: "Doja Cat · QQ音乐" },
  { title: "夜に駆ける", sub: "YOASOBI · 酷狗" },
  { title: "海底", sub: "一支榴莲 · 汽水" },
  { title: "Houdini", sub: "Dua Lipa · QQ音乐" },
  { title: "雨爱", sub: "杨丞琳 · 网易云" },
];

export const recent: ShelfItem[] = [
  { title: "世界", sub: "逃跑计划" },
  { title: "范特西", sub: "周杰伦" },
  { title: "Melodrama", sub: "Lorde" },
  { title: "春之雪", sub: "青葉市子" },
  { title: "Random Access Memories", sub: "Daft Punk" },
  { title: "冬眠", sub: "司南" },
];
