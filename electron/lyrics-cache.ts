import { app } from "electron";
import fs from "node:fs";
import { join } from "node:path";
import type { Lyrics } from "./providers/types";

/**
 * 歌词落盘缓存。
 *
 * 歌词是**每首歌固定不变**的内容，上游却经常在页面重开、切歌回来时重新问一遍；
 * 网易云与 QQ 的歌词接口偶发 5xx / ECONNRESET，重问一次就可能整首空白。
 *
 * 两条 TTL：
 *  - 拿到歌词：7 天。歌词不会过几小时就变。
 *  - 没拿到（null / 纯音乐）：10 分钟。上游的失败常常是暂时的，缓存太久会把
 *    一次网络抖动记成「这首歌没歌词」。
 *
 * 读失败一律当作「没有缓存」：缓存坏了不该让歌词功能跟着坏。
 */
const HIT_TTL = 7 * 24 * 3600_000;
const MISS_TTL = 10 * 60_000;

interface Entry {
  at: number;
  lyrics: Lyrics;
}

const dir = () => join(app.getPath("userData"), "lyrics");

/** 文件名只留安全字符：nativeId 里出现过 `/` 与冒号。 */
const safe = (value: string) => value.replace(/[^a-zA-Z0-9_.-]/g, "_").slice(0, 80);

const file = (provider: string, nativeId: string) =>
  join(dir(), safe(provider) + "__" + safe(nativeId) + ".json");

export function readLyricCache(provider: string, nativeId: string): Lyrics | null {
  try {
    const raw = JSON.parse(fs.readFileSync(file(provider, nativeId), "utf8")) as Entry;
    if (!raw || typeof raw.at !== "number" || !raw.lyrics) return null;
    const ttl = raw.lyrics.lrc ? HIT_TTL : MISS_TTL;
    if (Date.now() - raw.at > ttl) return null;
    return raw.lyrics;
  } catch {
    return null;
  }
}

export function writeLyricCache(provider: string, nativeId: string, lyrics: Lyrics): void {
  try {
    fs.mkdirSync(dir(), { recursive: true });
    fs.writeFileSync(file(provider, nativeId), JSON.stringify({ at: Date.now(), lyrics }), "utf8");
  } catch {
    /* 缓存写不进去不影响这次播放：下一次重新问上游就是了。 */
  }
}

/** 诊断/设置页用：歌词缓存占多少。 */
export function lyricCacheSize(): number {
  try {
    return fs.readdirSync(dir()).length;
  } catch {
    return 0;
  }
}
