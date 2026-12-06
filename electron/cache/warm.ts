import { net } from "electron";
import { Readable } from "node:stream";
import { mediaCache } from "./index";
import { mediaUrlFor } from "../media/protocol";
import { upstreamHeaders } from "../pure/remote-headers";

/** 同一首正在下载时不要重复起第二次请求。 */
const inFlight = new Set<string>();

export function cacheKey(provider: string, nativeId: string): string {
  return provider + ":" + nativeId;
}

/** 命中就返回本机协议地址；未命中返回 null，调用方走上游地址。 */
export async function cachedUrl(key: string): Promise<string | null> {
  const hit = await mediaCache().lookup(key);
  return hit ? mediaUrlFor(hit.path) : null;
}

/**
 * 后台把整曲落盘。
 *
 * 不在播放前等它：首播从上游流式播放，同时旁路下载一份，下一次点同一首才命中。
 * 失败一律静默——缓存是加速手段，不该让一首能播的歌变成不能播。
 */
export function warmCache(key: string, url: string): void {
  if (mediaCache().limitBytes() <= 0) return;
  if (inFlight.has(key)) return;
  inFlight.add(key);
  void (async () => {
    try {
      /* 旁路下载走的是主进程自己的请求，不经过 aurora-remote，
         所以要按 target 自己补上游头：B 站缺 Referer 会直接 403。 */
      const headers = upstreamHeaders(new URL(url));
      const res = await net.fetch(url, { headers });
      if (!res.ok || !res.body) return;
      const body = Readable.fromWeb(res.body as never);
      await mediaCache().store(key, body);
    } catch {
      /* 缓存失败不影响播放 */
    } finally {
      inFlight.delete(key);
    }
  })();
}
