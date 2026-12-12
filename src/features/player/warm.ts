/**
 * 一次性地址缓存。
 *
 * 播放地址带签名会过期，所以只留一条、只认一小段时间、用过就作废。
 * 单例 <audio> 连播时「淡出 → 换源 → 淡入」，换源那一下如果还要等上游回地址，
 * 静音缝就从半秒变成好几秒；把预取到的那份留在手边，这一段就只剩切源本身。
 *
 * 抽成工厂是为了能单独测：不匹配、过期、用过一次这三条都容易写错。
 */
export type WarmCache<T> = {
  /** 记一份地址，覆盖上一条。 */
  put: (trackId: string, value: T) => void;
  /** 取走并作废。曲目不匹配时不动上一条，过期则丢弃。 */
  take: (trackId: string) => T | null;
  /** 换档/手动换源时清掉，免得旧档地址被误用。 */
  clear: () => void;
};

export function createWarmCache<T>(ttlMs: number, now: () => number = Date.now): WarmCache<T> {
  let entry: { trackId: string; value: T; at: number } | null = null;

  return {
    put(trackId, value) {
      entry = { trackId, value, at: now() };
    },
    take(trackId) {
      const hit = entry;
      if (!hit || hit.trackId !== trackId) return null;
      entry = null;
      if (now() - hit.at > ttlMs) return null;
      return hit.value;
    },
    clear() {
      entry = null;
    },
  };
}
