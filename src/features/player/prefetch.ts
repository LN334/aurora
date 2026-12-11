import type { Track } from "../library/model";
import { usePlayer } from "./store";
import { resolveStream } from "./stream";

/**
 * 预取下一首的播放地址。
 *
 * 只问地址、不专门要音频体——主进程那边要不要顺手落盘，由缓存容量设置决定。
 * 好处是按下「下一首」时那一首已经解析过地址（缓存开着时甚至已经落盘），
 * 不用再等一轮 IPC + 上游往返。
 */
const PREFETCH_TIMEOUT_MS = 6000;
const PREFETCH_BUDGET_MS = 12000;

/** 每次预取 +1；切歌后旧结果自动作废，不写进任何地方。 */
let token = 0;
/** 上一次已经预取过的那首，别因为 playing 变化重复问。 */
let lastWarmedId: string | null = null;

/**
 * 顺序播放时的下一首。
 *
 * 随机模式的下一首是掷出来的，预取没有意义；单曲循环时下一首还是这一首，
 * 已经在放了，也不必再问。
 */
function peekNext(): Track | null {
  const s = usePlayer.getState();
  if (s.queue.length < 2) return null;
  if (s.shuffle) return null;
  if (s.repeat === "one") return null;
  return s.queue[(s.index + 1) % s.queue.length] ?? null;
}

export function prefetchNext(): void {
  const s = usePlayer.getState();
  if (!s.playing) return;
  const track = peekNext();
  if (!track?.id) return;
  if (lastWarmedId === track.id) return;
  if (!window.aurora?.provider) return;

  lastWarmedId = track.id;
  const mine = ++token;
  void resolveStream(track, {
    timeoutMs: PREFETCH_TIMEOUT_MS,
    budgetMs: PREFETCH_BUDGET_MS,
    isStale: () => token !== mine,
  }).catch(() => undefined);
}
