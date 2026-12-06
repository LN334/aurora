/**
 * 桌面歌词窗的鼠标判定（照搬旧版 Aurora 的四条规则与教训）。
 *
 * 单独抽成纯函数，是因为这段判定错了肉眼看不出来：改一次要重开窗口、移鼠标、
 * 看视频才能确认边界。旧版踩过的两个坑都在这里被挡掉：
 *  - 锁定态必须整窗穿透，**连歌词文字**也算；
 *  - 锁定态若开着「悬停临时接管」，只有控制条那一块接管鼠标。
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/**
 * 光标是否落在盒子里。`origin` 是窗口左上角的屏幕坐标，盒子是窗口内坐标
 * （渲染层 `getBoundingClientRect()` 就是这一套）。`pad` 给圆角一点余量。
 */
export function pointInBox(point: Point, origin: Point, box: Box | null, pad = 4): boolean {
  if (!box) return false;
  const left = origin.x + box.x - pad;
  const top = origin.y + box.y - pad;
  const right = origin.x + box.x + box.width + pad;
  const bottom = origin.y + box.y + box.height + pad;
  return point.x >= left && point.x <= right && point.y >= top && point.y <= bottom;
}

export interface HoverPoll {
  /** 控制条要不要浮出来。 */
  hovering: boolean;
  /** 指针是否落在控制条上（锁定时只有这里接管鼠标）。 */
  pointerInToolbar: boolean;
  /** 这一次要不窗口吃点击；false = 穿透到桌面。 */
  takeOver: boolean;
}

/**
 * 70ms 轮询一次的全部判定。
 *
 * 解锁：整窗可交互（要能拖动），指针进窗口就浮控制条，离开就收。
 * 锁定：默认整窗穿透；开了「悬停临时接管」时，只有控制条能接管鼠标。
 */
export function pollHover(args: {
  locked: boolean;
  hoverControls: boolean;
  point: Point;
  origin: Point;
  windowBox: Box | null;
  hitArea: Box | null;
  toolbarArea: Box | null;
}): HoverPoll {
  if (!args.locked) {
    const inside = pointInBox(args.point, args.origin, args.windowBox, 0);
    return { hovering: inside, pointerInToolbar: false, takeOver: true };
  }
  const onWords = pointInBox(args.point, args.origin, args.hitArea);
  const onTools = pointInBox(args.point, args.origin, args.toolbarArea);
  const hovering = args.hoverControls && (onWords || onTools);
  const pointerInToolbar = args.hoverControls && onTools;
  return { hovering, pointerInToolbar, takeOver: pointerInToolbar };
}
