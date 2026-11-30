/**
 * 桌面歌词窗口的鼠标判定。
 *
 * 单独放在 pure/ 下是因为上一轮踩过：同一段判定写在主进程里，靠肉眼和录屏
 * 看「锁了之后点得到点不到」，改一次要重开窗口、移鼠标、再看一遍，代价高还
 * 说不清边界。这里把规则抽成纯函数，`node --test` 直接跑。
 *
 * 四条规则：
 *  1. 未锁定：整窗可交互（要能拖动、点歌词跳转），控制条跟着鼠标进出来。
 *  2. 锁定：整窗穿透——**包括歌词文字**，鼠标悬在字上也必须落到桌面上。
 *  3. 锁定 + 允许悬停：只有控制条那一块接管鼠标，好让用户点得到播放与解锁；
 *     控制条浮出来这件事本身不改变穿透。
 *  4. 控制条不再是「解锁就常驻」。两种锁定态都只在指针落在窗口范围（解锁）
 *     或歌词/控制条上（锁定）时出现，移开即收起——这一条上一版漏了，解锁后
 *     控制条永远挂着，正好是用户报的那个毛病。
 */

interface Box {
  x: number
  y: number
  width: number
  height: number
}

interface Point {
  x: number
  y: number
}

/**
 * 光标是否落在某个盒子里。
 *
 * `origin` 是窗口在屏幕上的位置，盒子用的是窗口内坐标（渲染层上报的
 * `getBoundingClientRect()` 就是这一套）。`pad` 给一点余量：控制条是圆角小矩形，
 * 差两像素点不上会让人以为坏了。
 */
export function pointInBox(point: Point, origin: Point, box: Box | null, pad = 4): boolean {
  if (!box) return false
  const left = origin.x + box.x - pad
  const top = origin.y + box.y - pad
  const right = origin.x + box.x + box.width + pad
  const bottom = origin.y + box.y + box.height + pad
  return point.x >= left && point.x <= right && point.y >= top && point.y <= bottom
}

/** 这次要不要接管鼠标（返回 true = 窗口吃点击，false = 穿透到桌面）。 */
export function shouldTakeOver(args: {
  locked: boolean
  hoverControls: boolean
  pointerInToolbar: boolean
}): boolean {
  if (!args.locked) return true
  if (!args.hoverControls) return false
  return args.pointerInToolbar
}

interface HoverPoll {
  /** 控制条要不要浮出来（两种锁定态共用）。 */
  hovering: boolean
  /** 指针是否落在控制条上（锁定时只有这里接管鼠标）。 */
  pointerInToolbar: boolean
  /** 这一次要不要接管鼠标。 */
  takeOver: boolean
}

/**
 * 70ms 轮询一次的全部判定。
 *
 * 抽出来的原因和上面几条规则一样：接线错了没人看得出来。上一版主进程里
 * `if (locked || !hoverTakesOver()) return` 把整段判定变成死代码——锁上之后再
 * 也不计算指针位置，控制条永不出现，用户也就再也点不到解锁键。另一次是
 * `!locked` 分支直接返回 `hovering:false` 且轮询遇到未锁定就整段跳过，于是
 * 解锁后控制条既不会藏也没有悬停可谈。判定本身必须有入口，测试直接问
 * 「锁着、指针在字上，控制条该不该出来」。
 *
 * 解锁态用整窗矩形而不是歌词/控制条矩形：窗口这时全接鼠标，指针在透明边距
 * 里也该把控制条叫出来（不然移到窗口右下角想点关闭，得先猜着往字上靠）。
 */
export function pollHover(args: {
  locked: boolean
  /** 设置里「悬停时临时接管」那一位。解锁态不受它影响。 */
  hoverControls: boolean
  point: Point
  origin: Point
  /** 窗口自身的矩形（窗口内坐标），只有解锁态用。 */
  windowBox: Box | null
  hitArea: Box | null
  toolbarArea: Box | null
}): HoverPoll {
  if (!args.locked) {
    // 解锁：整窗可交互，指针进窗口就浮控制条，离开就收。
    const inside = pointInBox(args.point, args.origin, args.windowBox, 0)
    return { hovering: inside, pointerInToolbar: false, takeOver: true }
  }
  const onWords = pointInBox(args.point, args.origin, args.hitArea)
  const onTools = pointInBox(args.point, args.origin, args.toolbarArea)
  const hovering = args.hoverControls && (onWords || onTools)
  const pointerInToolbar = args.hoverControls && onTools
  return {
    hovering,
    pointerInToolbar,
    takeOver: shouldTakeOver({ locked: true, hoverControls: args.hoverControls, pointerInToolbar })
  }
}
