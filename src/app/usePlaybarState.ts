import { usePlayer } from "../features/player/store";
import { useSettings } from "../features/settings/store";

/**
 * 播放条的状态，只有两种：
 *
 * - ready：有歌（放着或暂停），整条常驻。
 * - asleep：一首都没在放，收成底部一条细线。
 *
 * 空着的条子不再给悬停唤起：以前鼠标碰到底部会滑回一条「未在播放」的瘦条，
 * 但没有歌的时候它除了挡内容什么也不做。现在无歌就是一条线，碰也不理。
 */
export type PlaybarState = "ready" | "asleep";

export function usePlaybarState(): PlaybarState {
  const hasTrack = usePlayer((s) => Boolean(s.track.id));
  const autoHide = useSettings((s) => s.value.autoHidePlaybar);
  /* 有歌、或者用户关掉了「空态收起」，都该常驻。 */
  return hasTrack || !autoHide ? "ready" : "asleep";
}
