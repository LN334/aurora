import { useEffect } from "react";
import { Icon } from "../ui/Icon";
import { AuroraMark } from "../ui/AuroraMark";
import { useView } from "./view";
import { useChrome } from "./chrome";
import { useSettings } from "../features/settings/store";

const win = window.aurora?.window;

/** 指针进到离窗口顶端这么高就请顶栏下来。压太窄鼠标冲顶会漏过去，太厚又变成「还没到顶就弹」。 */
const REVEAL_HEIGHT = 26;

/** 展开后的栏高，用来判断指针还在不在栏上（栏恒贴顶、恒全宽，所以只看 y 就够，不必去量矩形）。 */
const BAR_HEIGHT = 40;

/** 指针离开顶栏后多久收回。短一点才跟手，反正鼠标一移出窗口还有 mouseleave 兜底。 */
const HIDE_DELAY = 200;

/**
 * 顶栏：品牌、前进后退、窗口三键。
 *
 * 搜索已经搬去独立的浮层（SearchPalette），这里不再承担输入职责——
 * 所以收起、展开只跟指针位置有关，不必再为「焦点还在输入框里」留后门。
 */
export function Topbar() {
  const back = useView((s) => s.back);
  const forward = useView((s) => s.forward);
  const canBack = useView((s) => s.past.length > 0);
  const canForward = useView((s) => s.future.length > 0);
  const topbarRevealed = useChrome((s) => s.topbarRevealed);
  const reveal = useChrome((s) => s.reveal);
  const hide = useChrome((s) => s.hide);
  const alwaysShow = useSettings((s) => s.value.alwaysShowTopbar);

  /*
   * 开合状态写回 .app 的 data 属性，样式照着它走。
   * App 自己不订阅这个状态——顶栏一开一合就重渲整页，首页那一片卡片会肉眼可见地卡一下。
   */
  useEffect(() => {
    document
      .querySelector(".app")
      ?.setAttribute("data-topbar", alwaysShow || topbarRevealed ? "shown" : "hidden");
  }, [alwaysShow, topbarRevealed]);

  /*
   * 平时整条藏在窗口上方，指针碰到窗口顶部才滑下来。
   *
   * 判据两层：贴边（clientY <= REVEAL_HEIGHT）算「来叫它」，已展开时落在栏体高度内算「还在用」。
   * 两层都是纯数值比较，不碰 getBoundingClientRect——pointermove 一秒几十次，每次量一遍矩形就是强制同步布局，
   * 那是「卡卡的」的主因。栏恒贴顶、恒全宽，几何本来就能直接算出来。
   */
  useEffect(() => {
    if (alwaysShow) {
      reveal();
      return;
    }
    let timer: number | undefined;
    const cancel = () => {
      window.clearTimeout(timer);
      timer = undefined;
    };
    const arm = (delay = HIDE_DELAY) => {
      if (!useChrome.getState().topbarRevealed || timer !== undefined) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        hide();
      }, delay);
    };
    const onMove = (e: PointerEvent) => {
      const y = e.clientY;
      if (y <= REVEAL_HEIGHT || (useChrome.getState().topbarRevealed && y <= BAR_HEIGHT)) {
        cancel();
        reveal();
        return;
      }
      arm();
    };
    /*
     * 鼠标甩得比事件快，可能直接从栏下冲到窗口外，最后一帧还在热区下面——这一整串 pointermove 里没有一次
     * 落在热区，顶栏就「叫不起来」。所以鼠标从窗口顶上出去时反而要请它下来；从其它边出去才收。
     */
    const onLeave = (e: MouseEvent) => {
      cancel();
      if (e.clientY <= REVEAL_HEIGHT) {
        reveal();
        // 指针已经出界，没有 pointermove 能来收它，给个稍长的兜底。
        arm(HIDE_DELAY * 4);
        return;
      }
      hide();
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("mouseleave", onLeave);
    return () => {
      cancel();
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeave);
    };
  }, [alwaysShow, reveal, hide]);

  return (
    <header className="topbar drag">
      <div className="top-brand">
        <AuroraMark size={19} />
        <span className="brand-name">Aurora</span>
      </div>

      <div className="nav-btns no-drag">
        <button className="icon-btn" data-act="back" aria-label="后退" disabled={!canBack} onClick={back}>
          <Icon name="left" size={17} />
        </button>
        <button
          className="icon-btn"
          data-act="forward"
          aria-label="前进"
          disabled={!canForward}
          onClick={forward}
        >
          <Icon name="right" size={17} />
        </button>
      </div>

      <div className="topbar-right no-drag">
        <button className="icon-btn" aria-label="最小化" onClick={() => win?.minimize()}>
          <Icon name="minimize" size={15} />
        </button>
        <button className="icon-btn" aria-label="最大化" onClick={() => win?.toggleMaximize()}>
          <Icon name="maximize" size={13} />
        </button>
        <button className="icon-btn" aria-label="关闭" onClick={() => win?.close()}>
          <Icon name="close" size={15} />
        </button>
      </div>
    </header>
  );
}
