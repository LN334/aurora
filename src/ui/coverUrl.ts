/**
 * 封面地址按需缩到指定边长。
 *
 * 平台的图床都支持在 URL 上要尺寸，默认却给原始大图：网易云的歌单封面能到
 * 3000x3000，而列表里只画 40px。一张 3000 方的 RGBA 解码是 36MB，首页九十几张
 * 图加起来 600MB+，渲染进程与 GPU 进程全被它撑起来。
 *
 * 认不出的地址一律原样返回——宁可大一点，也不能把封面改坏。
 */
export function sizedCover(url: string | null | undefined, px: number): string | null {
  if (!url) return null;
  const base = url.startsWith("http://") ? "https://" + url.slice(7) : url;
  if (!/^https?:\/\//i.test(base)) return base;
  const n = Math.max(64, Math.min(1024, Math.round(px) || 64));

  // 网易云：p3.music.126.net/<hash>.jpg?param=130y130
  if (/music\.126\.net/i.test(base)) {
    return base.split("?")[0] + "?param=" + n + "y" + n;
  }

  // QQ 音乐：y.gtimg.cn/music/photo_new/T002R300x300M000<id>.jpg —— 只换 R 段
  if (/gtimg\.cn|qqmusic\.qq\.com/i.test(base)) {
    return /R\d+x\d+M000/i.test(base) ? base.replace(/R\d+x\d+M000/i, "R" + n + "x" + n + "M000") : base;
  }

  // 汽水 / 抖音：...~tplv-<模板>-resize:800:800.jpeg
  if (/(douyinpic|douyinstatic|byteimg|qishui)\.[a-z.]+/i.test(base) && /-resize:\d+:\d+/.test(base)) {
    return base.replace(/-resize:\d+:\d+/, "-resize:" + n + ":" + n);
  }

  // B 站：i0.hdslb.com/bfs/...jpg —— 后缀走 @320w_320h_1c.webp
  if (/hdslb\.com/i.test(base)) {
    const bare = base.split("@")[0];
    return bare + "@" + n + "w_" + n + "h_1c.webp";
  }

  return base;
}
