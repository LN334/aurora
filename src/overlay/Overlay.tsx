import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Close, Lock, Next, Pause, Play, Prev, Unlock } from '../ui/icons'
import { bridge } from '../bridge'
import { activeLineAt } from '../features/lyrics/timeline'
import { fitLyricSize, sungColor } from './visual'
import type { OverlayClock, OverlayState } from '../env'

/**
 * Font size belongs to the main process now (it is also a setting), so this file
 * only remembers the key an older build wrote.
 */
const SIZE_KEY = 'aurora.desktopLyrics.size'
const DEFAULT_SIZE = 34

const IDLE_STATE: OverlayState = {
  lines: [],
  title: '',
  artist: '',
  duration: 0,
  accent: ''
}

const IDLE_CLOCK: OverlayClock = { position: 0, playing: false }

/**
 * 本地时钟锚点：收到主进程那一下的位置，加上收到它的本地时刻。
 *
 * 桌面窗不再等主进程告诉自己「现在唱到第几行」——那样行切换会被主窗后台时
 * 250ms 一次的位置更新拖慢。锚点一到就以本地 performance.now() 往前推，切行
 * 在自己的帧循环里完成；4Hz 的锚点足够把 seek、暂停与漂移拉回来。
 */
interface ClockAnchor {
  position: number
  playing: boolean
  /** performance.now() at the moment the anchor arrived. */
  at: number
}

function positionAt(anchor: ClockAnchor, now = performance.now()): number {
  if (!anchor.playing) return anchor.position
  return anchor.position + (now - anchor.at) / 1000
}

/**
 * 这一句唱到第几个字了，0..1。
 *
 * 逐字时间只知道「每个字什么时候开口」，不知道它什么时候收声，所以一个字占的
 * 时间算到下一个字开口为止；最后一个字用行尾兜住。取不到逐字时退回行级匀速，
 * 和以前一模一样。
 *
 * 横向位置优先用测出的词框（见下面的 useLayoutEffect）：字宽不等，按字数摊
 * 会把边界画在还没唱的字上。量不到时（字体未就绪、词与行文对不齐）才退回
 * 整行按时间线性——有时间误差，至少不会指错字。
 */
function sungFill(
  now: number,
  words: { at: number; text: string }[],
  boxes: { left: number; width: number }[],
  at: number,
  to: number,
  width: number
): number {
  const parts = words ?? []
  const span = to - at
  const fallback = () => (span > 0 ? Math.min(1, Math.max(0, (now - at) / span)) * width : width)
  if (parts.length === 0 || span <= 0) return fallback()
  /*
   * 末词没有「下一个词」当结束时间，而行尾是下一句开口，中间常隔着一整段间奏。
   * 拿行尾兜底会让末词拖十几秒都唱不完，所以按常规词时估一个收声点。
   */
  let typical = span / parts.length
  if (parts.length > 1) {
    let sum = 0
    for (let index = 1; index < parts.length; index += 1) sum += parts[index].at - parts[index - 1].at
    typical = sum / (parts.length - 1)
  }
  const tail = Math.min(to, parts[parts.length - 1].at + Math.max(0.12, typical * 1.5))
  if (now >= tail) return width
  if (now <= at) return 0
  let index = parts.length - 1
  for (let candidate = 0; candidate < parts.length; candidate += 1) {
    const edge = candidate + 1 < parts.length ? parts[candidate + 1].at : tail
    if (now < edge) {
      index = candidate
      break
    }
  }
  const start = parts[index].at
  const edge = index + 1 < parts.length ? parts[index + 1].at : tail
  const inside = edge > start ? Math.min(1, Math.max(0, (now - start) / (edge - start))) : 1
  const box = boxes[index]
  if (!box || boxes.length !== parts.length) return fallback()
  return box.left + box.width * inside
}

/**
 * The desktop lyric strip.
 *
 * The window is a transparent, always-on-top sheet of text. Three things carry
 * the design, and everything else is scaffolding:
 *
 *  - the line is one unbroken sentence. It never wraps (a phrase split over
 *    two lines stops being a phrase) and never shows an ellipsis (an ellipsis
 *    eats the rhyme); it shrinks to fit instead. Contrast comes from a shadow
 *    stack, not from a plate: a rectangle behind the words reads as a rendering
 *    bug on a wallpaper.
 *  - the fill is the same line painted again in the artwork accent and
 *    revealed as the line is sung. It is the one thing that distinguishes a
 *    lyric overlay from a subtitle, so it gets the most attention: the accent is
 *    pulled into a legible saturation/lightness band (sungColor), the leading
 *    edge is feathered by a soft mask instead of a hard clip, and the line
 *    arrives with a short rise-and-focus animation so crossing a line boundary
 *    looks deliberate.
 *  - the toolbar appears only while the pointer is on the strip. It is the
 *    one place with a surface; at rest the words sit directly on the desktop.
 *
 * Three interaction states matter:
 *
 *  - locked: the window ignores the mouse, so it never eats a click meant for
 *    the app underneath. While the pointer is over the strip the window takes the
 *    mouse back only over the toolbar, which is what makes its buttons reachable
 *    without unlocking;
 *  - hovered: the pointer is on the strip (locked) or anywhere inside the
 *    window (unlocked), so the toolbar fades in;
 *  - unlocked: the window takes the mouse everywhere it covers, for dragging.
 *    Its toolbar is still hover-only: the window taking the mouse only means the
 *    buttons are reachable, not that the strip should keep them on screen.
 */
export function Overlay() {
  const [snapshot, setSnapshot] = useState<OverlayState>(IDLE_STATE)
  const [clock, setClock] = useState<OverlayClock>(IDLE_CLOCK)
  const [lineIndex, setLineIndex] = useState(-1)
  const [locked, setLocked] = useState(true)
  const [size, setSize] = useState(DEFAULT_SIZE)
  /* 显示偏好（下一句 / 译文 / 对齐）由设置页写、主进程推过来。 */
  const [display, setDisplay] = useState<{
    showNext: boolean
    showTranslation: boolean
    align: 'center' | 'left'
  }>({ showNext: true, showTranslation: true, align: 'center' })
  const [hovering, setHovering] = useState(false)
  /** Size the current line had to be rendered at to fit the window, or null when it fits. */
  const [fitSize, setFitSize] = useState<number | null>(null)
  const stack = useRef<HTMLDivElement | null>(null)
  const toolbar = useRef<HTMLDivElement | null>(null)
  const line = useRef<HTMLDivElement | null>(null)
  /* 每个词在行里的横向位置（px，相对行首）。逐字时间只给「第几个词」，像素得量。 */
  const boxes = useRef<{ left: number; width: number }[]>([])
  /* 本地时钟的起点。每条时钟消息都重设，行内推进只读它。 */
  const anchor = useRef<ClockAnchor>({ position: 0, playing: false, at: 0 })

  useEffect(() => bridge.overlay.onState(setSnapshot), [])

  /* 锁定态可能从设置页改：主进程推来状态，页面跟着换拖动区域与图标。 */
  useEffect(() => bridge.overlay.onStatus((status) => setLocked(status.locked)), [])

  /*
   * 时钟锚点。
   *
   * setState 是为了让进度与暂停样式跟着重算；连续推进由下面的 rAF 循环读取
   * anchor 完成，不依赖 React 每帧渲染。
   */
  useEffect(
    () =>
      bridge.overlay.onClock((next) => {
        anchor.current = { position: next.position, playing: next.playing, at: performance.now() }
        setClock(next)
      }),
    []
  )

  useEffect(() => {
    void bridge.overlay.getStatus().then((status) => {
      setLocked(status.locked)
      setSize(status.size)
      setDisplay({
        showNext: status.showNext,
        showTranslation: status.showTranslation,
        align: status.align
      })
    })
    return bridge.overlay.onDisplay(setDisplay)
  }, [])

  /*
   * The size lives in the main process, not here.
   *
   * It used to be this window's own localStorage, which made it invisible to
   * the settings page - the two windows could disagree and neither could see the
   * other. The main process is now the single source, this window and the
   * settings page both write to it, and the change comes back as overlay:size.
   */
  useEffect(() => {
    const stop = bridge.overlay.onSize(setSize)
    // One-time migration: a value left behind by an older build is handed over
    // and then removed, so there is only ever one answer from here on.
    const legacy = Number.parseInt(localStorage.getItem(SIZE_KEY) ?? '', 10)
    if (Number.isFinite(legacy)) {
      localStorage.removeItem(SIZE_KEY)
      void bridge.overlay.setSize(Math.min(64, Math.max(18, legacy)))
    }
    return stop
  }, [])

  /*
   * Pick the active line from the local clock.
   *
   * This used to be handed over by the main process, which could only tell us a
   * line had changed after its own position store updated - 250ms in the
   * background, plus a push across the process boundary. Running the lookup on
   * the strip's own frame clock removes both delays: the line flips on the frame
   * its timestamp is crossed.
   */
  useEffect(() => {
    let frame = 0
    const step = () => {
      const next = activeLineAt(snapshot.lines, positionAt(anchor.current))
      setLineIndex((prev) => (prev === next ? prev : next))
      frame = requestAnimationFrame(step)
    }
    step()
    return () => cancelAnimationFrame(frame)
  }, [snapshot.lines])

  /*
   * Report the stack's box whenever it changes size.
   *
   * The window is a strip (about 980x160) and the words are a small column inside
   * it. Telling the main process where that column is keeps the invisible margins
   * click-through even when the lyrics themselves are interactive. The toolbar is
   * part of the box on purpose: hiding it with display:none would shrink the
   * hit area the moment the pointer moved down towards its buttons.
   */
  useEffect(() => {
    const element = stack.current
    if (!element) return
    const report = () => {
      const rect = element.getBoundingClientRect()
      void bridge.overlay.setHitArea({
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height
      })
    }
    report()
    const observer = new ResizeObserver(report)
    observer.observe(element)
    return () => observer.disconnect()
  }, [size, lineIndex, snapshot, clock.playing])

  /*
   * 工具条自己的矩形也要报给主进程。
   *
   * 锁定之后只有这一块会接管鼠标：歌词文字要穿透（否则桌面上的点击被吃掉，
   * 看起来就是「锁了没锁住」），但控制栏得点得到。它用 visibility 隐藏、不改变
   * 布局，所以矩形一直有效。
   */
  useEffect(() => {
    const element = toolbar.current
    if (!element) return
    const report = () => {
      const rect = element.getBoundingClientRect()
      void bridge.overlay.setToolbarArea({
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height
      })
    }
    report()
    const observer = new ResizeObserver(report)
    observer.observe(element)
    return () => observer.disconnect()
  }, [locked, size, lineIndex, snapshot])

  /*
   * Walk the fill forward locally.
   *
   * A gradient mask is used rather than clip-path, and it needs a real frame
   * clock: at ten steps a second the feathered edge visibly jumps forward in
   * chunks, which reads as stutter rather than singing.
   *
   * 时钟锚点每 4Hz 到一次，effect 因此跟着重起 rAF；推进本身每帧读 anchor，
   * 所以中途的锚点变化（seek、暂停）下一帧就能跟上。暂停时只画一次，不空转。
   */
  useEffect(() => {
    /*
     * Written on the line, not on the filled copy: the fill and the bright leading
     * edge are two siblings, and a custom property set on one of them is invisible
     * to the other. The line is their common parent, so both inherit the same
     * value and their masks stay locked to the same edge.
     */
    const element = line.current
    const current = lineIndex >= 0 ? snapshot.lines[lineIndex] : undefined
    if (!element || !current) return
    const at = current.time
    const to = snapshot.lines[lineIndex + 1]?.time ?? null
    /*
     * 进度写成 px，不是百分比。
     *
     * 百分比是相对整行宽度的，而字宽不等：i 只有 w 的四分之一，英文歌词里按字数
     * 推进的边界会跑到还没唱的字上。每个词的宽度由量出的词框决定。
     */
    const paint = (px: number) => {
      element.style.setProperty('--progress', px <= 0 ? '-40px' : px.toFixed(2) + 'px')
    }
    if (to === null || to <= at) {
      // Unsynchronised lyrics: paint the line plainly. Faking a progress that
      // means nothing is worse than showing none.
      paint(0)
      return
    }
    const width = element.getBoundingClientRect().width
    const words = current.words ?? []
    const sample = () => sungFill(positionAt(anchor.current), words, boxes.current, at, to, width)
    let frame = 0
    const step = () => {
      paint(sample())
      // 暂停时停在这个位置：下一次锚点（继续播放或 seek）会重起这个 effect。
      if (anchor.current.playing) frame = requestAnimationFrame(step)
    }
    step()
    return () => cancelAnimationFrame(frame)
  }, [lineIndex, snapshot, clock])

  /*
   * 每个词在行里的横向位置。
   *
   * 不往行里插 span：那会改变字距（inline 元素之间多出空白），而且 fill/lead
   * 两个副本还得各量一遍。直接用 Range 在文本节点上取矩形，DOM 不动。
   */
  useLayoutEffect(() => {
    const element = line.current
    const node = element?.querySelector('.lyric-line__base')?.firstChild
    const current = lineIndex >= 0 ? snapshot.lines[lineIndex] : undefined
    const words = current?.words ?? []
    /* 先清掉上一行的框：新行量不出来时不能沿用旧边界。 */
    boxes.current = []
    if (!element || !node || node.nodeType !== Node.TEXT_NODE || words.length === 0) return
    const text = node.textContent ?? ''
    /*
     * 词拼起来必须与这一行一模一样，否则「第几个词的框」对不上文本位置。
     * 差一个字就会让 Range 越界抛错——那会卸掉整棵组件树，桌面歌词直接空白。
     */
    const total = words.reduce((sum, word) => sum + word.text.length, 0)
    if (total !== text.length) return
    const measure = () => {
      try {
        const base = element.getBoundingClientRect()
        const range = document.createRange()
        const next: { left: number; width: number }[] = []
        let offset = 0
        for (const word of words) {
          const stop = Math.min(text.length, offset + word.text.length)
          if (stop <= offset) return
          range.setStart(node, offset)
          range.setEnd(node, stop)
          const box = range.getBoundingClientRect()
          next.push({ left: box.left - base.left, width: box.width })
          offset = stop
        }
        boxes.current = offset === text.length ? next : []
      } catch {
        /* 量不到就退回整行比例：边界略偏，总好过整页不显示。 */
        boxes.current = []
      }
    }
    measure()
    // 字体是异步换上的：换完字宽会变，不重量一次边界会错半句。
    void document.fonts.ready.then(measure).catch(() => undefined)
  }, [lineIndex, snapshot, size, fitSize])

  /*
   * Shrink the line to the window.
   *
   * Measured against the rendered element rather than estimated from character
   * counts: mixed Chinese and Latin text has no useful per-character width, and a
   * wrong estimate either clips the last character or shrinks a short line for no
   * reason. The percentage the fill uses is relative to this same element, so the
   * two copies stay aligned whatever size the line ends up at.
   */
  useLayoutEffect(() => {
    const element = line.current
    const current = lineIndex >= 0 ? snapshot.lines[lineIndex] : undefined
    if (!element || !current) {
      setFitSize(null)
      return
    }
    const measure = () => {
      // Ask for the base size first: a previous line's shrink must not be
      // inherited by this one.
      element.style.setProperty('--line-size', size + 'px')
      /*
       * scrollWidth, not offsetWidth. The line is max-width: 100%, so its box
       * stops at the window edge and offsetWidth would report the clamped box -
       * a long line then looks like it fits and is clipped instead of shrunk.
       * scrollWidth keeps reporting the width the text actually wants.
       */
      const measured = element.scrollWidth
      const available = Math.max(240, window.innerWidth - 48)
      setFitSize(Math.round(fitLyricSize(size, measured, available) * 2) / 2)
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [size, lineIndex, snapshot])

  const setLock = async (next: boolean) => {
    const applied = await bridge.overlay.setLocked(next)
    setLocked(applied)
  }

  /*
   * 控制条只在指针位于窗口上时显示，两种锁定态一致；是否显示由主进程判定
   * （锁定时窗口本身收不到鼠标事件，页面测不了）。
   *
   * 上一版是「解锁就常显」，于是解锁之后控制条再也不收起来——正是用户报的
   * 那个毛病。
   */
  useEffect(() => bridge.overlay.onHover(setHovering), [])
  const active = hovering

  const current = lineIndex >= 0 ? snapshot.lines[lineIndex] : undefined
  const next = current ? snapshot.lines[lineIndex + 1] : undefined
  const idleTitle = snapshot.title || 'Aurora 桌面歌词'

  /*
   * 译文与原文分开两行，和舞台、播放页用同一份数据。
   *
   * 主进程推来的快照已经把两种语言分好了（line.translation），这里不再拆
   * 字符串：桌面歌词窗口只有一句话的位置，原文照常渐亮，译文以小一号的字贴在
   * 下面。
   */
  const stackClass = [
    'lyric-stack',
    locked ? 'is-locked' : 'is-unlocked',
    active ? 'is-active' : '',
    clock.playing ? '' : 'is-paused',
    display.align === 'left' ? 'is-left' : ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className="lyric-layer">
      <div
        ref={stack}
        className={stackClass}
        style={{
          ['--size' as string]: size + 'px',
          ['--accent' as string]: snapshot.accent || '#7d8899',
          ['--fill' as string]: sungColor(snapshot.accent)
        }}
      >
        <div className="lyric-words">
          {/* Re-keyed per line: the arrival animation is a remount, not a class toggle. */}
          <div className="lyric-current" key={current ? lineIndex + ':' + current.text : 'idle:' + idleTitle}>
            {current ? (
              <>
                <div
                  className="lyric-line"
                  ref={line}
                  style={{ ['--line-size' as string]: (fitSize ?? size) + 'px' }}
                >
                  <span className="lyric-line__base">{current.text}</span>
                  <span className="lyric-line__fill" aria-hidden="true">
                    {current.text}
                  </span>
                  <span className="lyric-line__lead" aria-hidden="true">
                    {current.text}
                  </span>
                </div>
                {display.showTranslation && current.translation ? (
                  <div className="lyric-line__sub">{current.translation}</div>
                ) : null}
              </>
            ) : (
              // Lyrics are not the only useful thing to show: this keeps the strip
              // meaningful for instrumentals and untagged files.
              <div className="lyric-idle">
                <span className="lyric-idle__note" aria-hidden="true">
                  {clock.playing ? '♪' : '❙❙'}
                </span>
                <span className="lyric-idle__title">{idleTitle}</span>
                {snapshot.artist ? <span className="lyric-idle__artist">{snapshot.artist}</span> : null}
              </div>
            )}
          </div>
          {display.showNext && current && next?.text ? <div className="lyric-next">{next.text}</div> : null}
        </div>

        <div className="lyric-toolbar" ref={toolbar}>
          <span className="lyric-toolbar__transport">
            <button
              className="lyric-tool"
              onClick={() => void bridge.overlay.command('prev')}
              title="上一首"
              aria-label="上一首"
            >
              <Prev size={17} strokeWidth={1.9} />
            </button>
            <button
              className="lyric-tool lyric-tool--key"
              onClick={() => void bridge.overlay.command('toggle')}
              title={clock.playing ? '暂停' : '播放'}
              aria-label={clock.playing ? '暂停' : '播放'}
            >
              {clock.playing ? <Pause size={17} strokeWidth={1.9} /> : <Play size={17} strokeWidth={1.9} />}
            </button>
            <button
              className="lyric-tool"
              onClick={() => void bridge.overlay.command('next')}
              title="下一首"
              aria-label="下一首"
            >
              <Next size={17} strokeWidth={1.9} />
            </button>
          </span>

          <span className="lyric-toolbar__tools">
            <button
              className={'lyric-tool lyric-tool--sm' + (locked ? ' is-on' : '')}
              onClick={() => void setLock(!locked)}
              title={locked ? '解锁位置（解锁后能拖动）' : '锁定位置（锁定后鼠标穿透）'}
              aria-label={locked ? '解锁位置' : '锁定位置'}
            >
              {locked ? <Lock size={15} strokeWidth={1.7} /> : <Unlock size={15} strokeWidth={1.7} />}
            </button>
            <button
              className="lyric-tool lyric-tool--sm"
              onClick={() => void bridge.overlay.close()}
              title="关闭桌面歌词"
              aria-label="关闭桌面歌词"
            >
              <Close size={15} strokeWidth={1.7} />
            </button>
          </span>
        </div>
      </div>
    </div>
  )
}
