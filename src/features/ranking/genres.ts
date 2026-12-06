/**
 * 榜单按风格归类。
 *
 * 只做「找得到」的粗分，不改榜名、不合并榜：平台叫「巅峰榜·热歌」就还是那个名字，
 * 这里只是让人在两平台共一百多个榜里能按风格挑。
 */
export type GenreKey =
  | "hot"
  | "new"
  | "soar"
  | "rap"
  | "edm"
  | "guofeng"
  | "acg"
  | "film"
  | "variety"
  | "karaoke"
  | "classic"
  | "foreign"
  | "car"
  | "other";

export const GENRES: { key: GenreKey; label: string; re: RegExp }[] = [
  { key: "hot", label: "热歌", re: /热歌|流行|排行榜周榜|TOP\d+|听歌识曲|音乐巅峰/i },
  { key: "new", label: "新歌", re: /新歌/ },
  { key: "soar", label: "飙升", re: /飙升|原创|实时|热度|分享榜/ },
  { key: "rap", label: "说唱", re: /说唱|嘻哈|Rap/i },
  { key: "edm", label: "电音", re: /电音|电子|DJ|舞曲|Beatport|高能|慢摇/i },
  { key: "guofeng", label: "国风", re: /国风|古风|国乐|戏曲|民谣/ },
  { key: "acg", label: "ACG", re: /ACG|二次元|动漫|游戏|VOCALOID|虚拟/i },
  { key: "film", label: "影视", re: /影视|电影|电视|原声/ },
  { key: "variety", label: "综艺", re: /综艺|音乐合伙人|新歌声/ },
  { key: "karaoke", label: "KTV", re: /KTV|唛|欢唱/i },
  { key: "classic", label: "古典", re: /古典|钢琴|器乐|爵士/ },
  {
    key: "foreign",
    label: "外语",
    re: /欧美|UK|美国|Billboard|日本|Oricon|韩国|韩语|俄|泰|越|法语|全球|台湾|香港/i
  },
  { key: "car", label: "车载", re: /车载|车友|爱听榜/ },
];

/** 榜名对不上任何一类时归「其他」，不硬塞。 */
export function classifyBoard(name: string): GenreKey {
  for (const g of GENRES) {
    if (g.re.test(name)) return g.key;
  }
  return "other";
}
