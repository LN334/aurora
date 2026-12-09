import { useEffect, useState } from "react";
import { usePlayer } from "../features/player/store";
import { useSettings } from "../features/settings/store";

/**
 * 播放条的三种状态：
 *
 * - ready：有歌（放着或暂停），整条常驻。
 * - idle：一首都没在放，先落成一条薄条，写明「未在播放」。
 * - asleep：薄条也收起来，底部只剩一条细线；鼠标碰到底部再滑回来。
 *
 * 判定放在一处，App 只负责把结果写到 data-playbar 上，样式再按属性走。
 */
export type PlaybarState = "ready" | "idle" | "asleep";

/** 鼠标进到底部这么高就算「想看播放条」。比 6px 的细线宽，不然很难碰到。 */
const HOT_ZONE = 24;

/** 没在放歌时，鼠标离开底部多久后收起。 */
const IDLE_DELAY = 1200;

export function usePlaybarState(): PlaybarState {
  const hasTrack = usePlayer((s) => Boolean(s.track.id));
  const autoHide = useSettings((s) => s.value.autoHidePlaybar);
  const [asleep, setAsleep] = useState(false);

  useEffect(() => {
    /* 有歌、或者用户关掉了「未播放时收起」，都不该睡。 */
    if (hasTrack || !autoHide) {
      setAsleep(false);
      return;
    }

    let timer: number | undefined;
    const arm = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = undefined;
        setAsleep(true);
      }, IDLE_DELAY);
    };

    const onMove = (e: PointerEvent) => {
      if (e.clientY >= window.innerHeight - HOT_ZONE) {
        window.clearTimeout(timer);
        timer = undefined;
        setAsleep(false);
        return;
      }
      /* 已经挂上计时就别每次移动都重来，否则只要鼠标在动就永远收不起来。 */
      if (timer === undefined) arm();
    };

    const onLeave = () => {
      if (timer === undefined) arm();
    };

    arm();
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("mouseleave", onLeave);
    window.addEventListener("blur", onLeave);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("blur", onLeave);
    };
  }, [hasTrack, autoHide]);

  if (hasTrack) return "ready";
  return asleep ? "asleep" : "idle";
}