import { BrowserWindow, screen, type Rectangle } from 'electron'
import path from 'node:path'
import { startFullscreenWatch, stopFullscreenWatch } from './fullscreen-watch'
import { pollHover, shouldTakeOver } from './pure/overlay-hit'
import { APP_ORIGIN } from './protocols/app-protocol'
import {
  LYRIC_SIZE_MAX,
  LYRIC_SIZE_MIN,
  loadSettings,
  saveSettings,
  type OverlayAlign
} from './settings'

/**
 * The desktop lyric window.
 *
 * A separate frameless, transparent, always-on-top `BrowserWindow` that floats
 * over every other window. Two behaviours are the whole design:
 *
 *  - **Locked** (the default) the window ignores the mouse entirely, so it never
 *    eats a click meant for whatever is underneath. `forward: true` keeps
 *    mouse-move delivery so hover styling still works.
 *  - **Unlocked** it can be dragged and its control strip is reachable.
 *
 * It is shown with `showInactive()` so appearing never steals focus from what the
 * user was doing - an overlay that grabs focus on launch is worse than no
 * overlay.
 */

export interface OverlayLine {
  /** 这一行开口的时间（秒，相对歌曲开头）。 */
  time: number
  text: string
  translation: string | null
  /** 逐字时间；空数组表示这行没有逐字，退回行级匀速。 */
  words: { at: number; text: string }[]
}

/**
 * 桌面歌词的整份快照：歌词时间轴 + 曲目信息。
 *
 * 时间轴整份推过去，而不是「当前行 + 下一行」：桌面窗据此自己做行切换，不必
 * 等主窗那边按帧（隐藏时 250ms）更新出来的 active line。主窗只在切歌、歌词
 * 加载这类真正变化的时候重推快照。
 */
export interface OverlayState {
  /** 整份歌词；空数组表示没有同步歌词，窗口显示曲名。 */
  lines: OverlayLine[]
  title: string
  artist: string
  /** 曲长（秒）；0 表示还不知道。 */
  duration: number
  /** 封面主色，桌面窗拿它给已唱的字上色。 */
  accent: string
}

/**
 * 播放时钟锚点。
 *
 * 单独一条高频通道，只带两个数：位置与是否在放。桌面窗收到后以本地
 * `performance.now()` 往前推，行切换因此不再受主窗位置更新节流的限制；4Hz 的
 * 锚点足够把 seek、暂停和长时间漂移拉回来，又不用每帧跨进程。
 */
export interface OverlayClock {
  position: number
  playing: boolean
}

export interface OverlayStatus {
  open: boolean
  locked: boolean
  /** Font size of the strip, in px. Mirrors `src/env.d.ts`. */
  size: number
  /**
   * 窗口此刻是否真的在屏幕上。
   *
   * 和 `open` 分开：舞台或主窗全屏时窗口还开着，只是被收起来（hide），退出后
   * 原样放回来。设置页与探针都靠这一位区分「关掉了」和「暂时让位」。
   */
  visible: boolean
  /** 下一句是否显示。渲染层照着画，不在自己的 localStorage 里另存一份。 */
  showNext: boolean
  /** 译文是否显示。 */
  showTranslation: boolean
  /** 文字对齐。 */
  align: OverlayAlign
}

/** 桌面歌词的显示偏好，作为整体推给歌词窗口。 */
export type OverlayDisplay = Pick<OverlayStatus, 'showNext' | 'showTranslation' | 'align'>

const DEV_URL = 'http://127.0.0.1:5173'
const isDev = process.argv.includes('--dev')

const DEFAULT_WIDTH = 980
const MIN_WIDTH = 320
const MIN_HEIGHT = 88

/**
 * The strip has to hold three things: the line, the next line, and the toolbar
 * that fades in underneath them on hover. The toolbar is always in the layout -
 * it only changes opacity - so the window never resizes when the pointer moves,
 * which would otherwise make the hit box jump under the cursor.
 */
function heightFor(size: number): number {
  // 一行原文、一行译文、一行下一句，再加工具栏：比只有原文的年代多出约一行
  // 小字的高度。上限仍是 320——再高就没人信它是「桌面歌词」了。
  return Math.round(Math.min(320, Math.max(140, size * 2.2 + 82)))
}

let overlay: BrowserWindow | null = null
let locked = true
/**
 * Whether the pointer is currently over the lyrics.
 *
 * This is polled in the main process rather than reported by the page: a locked
 * window ignores the mouse, and on Windows the forwarded mouse-move events do
 * not arrive at all in that state (measured, not assumed). Polling the cursor is
 * the only way to know the user is aiming at the strip.
 *
 * It matters because "locked" is not the same thing as "unusable": the window
 * ignores the mouse so it never eats a click meant for the app underneath, but
 * the moment the pointer is actually on the lyrics the buttons should work.
 * Without this the only way to reach them was a keyboard shortcut, which is the
 * "weird to operate" part of a floating widget whose controls are invisible.
 */
let hovering = false

let hoverTimer: NodeJS.Timeout | undefined
/** Held while the window is closed so it renders instantly when reopened. */
let latest: OverlayState | null = null
/** 最近一次时钟锚点。窗口打开时补发一次，重开不会停在旧位置。 */
let latestClock: OverlayClock = { position: 0, playing: false }
let notify: (status: OverlayStatus) => void = () => undefined

/**
 * 主窗自己进了全屏、用户打开舞台、或系统里别的程序占着屏幕时，桌面歌词先让开。
 *
 * 前两种是应用自己知道的事（窗口事件、舞台开关），第三种要问系统：Windows 的
 * `SHQueryUserNotificationState` 会说「全屏应用在跑」或「演示模式」，Electron
 * 没有绑定，交给 fullscreen-watch 常驻轮询。三路各占一位，谁都不该顺手撤掉别人
 * 那一份抑制。
 *
 * 只 hide 不 destroy：恢复时 `showInactive` 就够，重开窗口会白等一次渲染。
 */
const hiddenReasons = new Set<'app' | 'system'>()

function applySuppressed(): void {
  if (!overlay || overlay.isDestroyed()) return
  if (hiddenReasons.size > 0) {
    if (overlay.isVisible()) overlay.hide()
    return
  }
  overlay.showInactive()
}

function setSuppressedReason(reason: 'app' | 'system', next: boolean): boolean {
  const wanted = Boolean(next)
  if (wanted === hiddenReasons.has(reason)) return hiddenReasons.size > 0
  if (wanted) hiddenReasons.add(reason)
  else hiddenReasons.delete(reason)
  applySuppressed()
  return hiddenReasons.size > 0
}

export function setOverlaySuppressed(next: boolean): boolean {
  return setSuppressedReason('app', next)
}

/** 系统里别的程序全屏了，来自 fullscreen-watch 的轮询。 */
function setOverlaySuppressedBySystem(next: boolean): boolean {
  return setSuppressedReason('system', next)
}

export function initOverlay(onStatus: (status: OverlayStatus) => void): void {
  notify = onStatus
}

function notifyStatus(): void {
  const current = status()
  notify(current)
  /*
   * 桌面窗自己也要知道锁定态变了。
   *
   * 窗口的鼠标穿透由这里决定，但页面按锁定态换拖动区域和图标：从设置页或
   * 托盘改了锁定，页面若不跟着变，解锁之后仍然没有拖动区域——看起来就是
   * 「解了锁还是拖不动」。
   */
  if (overlay && !overlay.isDestroyed()) overlay.webContents.send('overlay:status', current)
}

function defaultBounds(): Rectangle {
  const { workArea } = screen.getPrimaryDisplay()
  const height = heightFor(lyricSize())
  const width = Math.min(DEFAULT_WIDTH, Math.round(workArea.width * 0.72))
  return {
    width,
    height,
    x: Math.round(workArea.x + (workArea.width - width) / 2),
    y: Math.round(workArea.y + workArea.height - height - 72)
  }
}

/**
 * Keep the strip on a display that exists.
 *
 * Monitors get unplugged and resolutions change; a saved position from last
 * month can land entirely off-screen, which looks exactly like the feature being
 * broken.
 */
function clampBounds(bounds: Rectangle): Rectangle {
  const display = screen.getDisplayMatching(bounds)
  const area = display.workArea

  const width = Math.min(Math.max(bounds.width, MIN_WIDTH), area.width)
  const height = Math.min(Math.max(bounds.height, MIN_HEIGHT), area.height)
  const x = Math.min(Math.max(bounds.x, area.x), area.x + area.width - width)
  const y = Math.min(Math.max(bounds.y, area.y), area.y + area.height - height)

  return { x, y, width, height }
}

/**
 * 锁住时悬停要不要临时接管，读设置里那一位。
 *
 * 默认开：锁住只是「平时不挡」，不是「永远动不了」。关掉的人要的是绝对穿透，
 * 那就连悬停也不许接管。
 */
function hoverTakesOver(): boolean {
  return loadSettings().overlayHoverControls !== false
}

/**
 * 上一次真正下发过的穿透状态。
 *
 * 悬停轮询每 70ms 跑一圈，而 Windows 上反复调 setIgnoreMouseEvents 会把
 * `forward` 的鼠标转发弄坏——控制条看得见却点不动。只在状态翻转时下发。
 */
let takingOver: boolean | null = null

function applyLock(): void {
  if (!overlay || overlay.isDestroyed()) return
  /*
   * 未锁定：整窗可交互（要能拖动、点歌词跳转）。
   * 锁定：整窗穿透——**包括歌词文字**；只有控制条那一块接管，好让用户点得到
   * 播放与解锁。控制条浮出来这件事本身不改变穿透。
   */
  const takeOver = shouldTakeOver({
    locked,
    hoverControls: hoverTakesOver(),
    pointerInToolbar
  })
  if (takeOver === takingOver) return
  takingOver = takeOver
  overlay.setIgnoreMouseEvents(!takeOver, { forward: true })
}

/** Tell the strip what the pointer is doing so it can reveal its controls. */
function notifyHover(): void {
  if (!overlay || overlay.isDestroyed()) return
  overlay.webContents.send('overlay:hover', hovering)
}

function stopHoverPolling(): void {
  if (hoverTimer) clearInterval(hoverTimer)
  hoverTimer = undefined
}

/**
 * 一次指针判定。
 *
 * 锁定与解锁都要跑：锁定态用它决定控制条浮不浮出、控制条那一块接不接管；
 * 解锁态用它决定控制条要不要收起来。上一版遇到未锁定就整段跳过，于是解锁后
 * 控制条一直挂着——那正是用户报的「不锁定状态下控制条不会自动隐藏」。
 */
function pollHoverOnce(): void {
  if (!overlay || overlay.isDestroyed()) return
  const bounds = overlay.getBounds()
  /*
   * 整个判定走 pollHover：指针在字上要浮出控制条、在控制条上要接管鼠标，
   * 两件事必须一起算。以前这里分两段写，前一段的提前 return 让后一段永不执行，
   * 锁上之后再没有控制条，也就没有解锁键。
   */
  const next = pollHover({
    locked,
    hoverControls: hoverTakesOver(),
    point: screen.getCursorScreenPoint(),
    origin: { x: bounds.x, y: bounds.y },
    windowBox: { x: 0, y: 0, width: bounds.width, height: bounds.height },
    hitArea,
    toolbarArea
  })
  pointerInToolbar = next.pointerInToolbar
  /* 从字面挪到控制条上时 hovering 仍是 true，接管却要变。 */
  setHovering(next.hovering)
  applyLock()
}

/**
 * 70ms 一次。比把指针从桌面挪到歌词上快得多，而每次只做两次矩形判定；窗口
 * 关掉时轮询随之停止，不留空转的定时器。
 */
function startHoverPolling(): void {
  stopHoverPolling()
  hoverTimer = setInterval(pollHoverOnce, 70)
}

function sendState(): void {
  if (!latest || !overlay || overlay.isDestroyed()) return
  overlay.webContents.send('overlay:state', latest)
}

function sendClock(): void {
  if (!overlay || overlay.isDestroyed()) return
  overlay.webContents.send('overlay:clock', latestClock)
}

/**
 * Send the font size to the overlay window.
 *
 * Called on open and on every change; `lastSize` keeps the open path from
 * re-sending on every status update, which happens on show/hide/move too.
 */
let lastSize = 0

function sendSize(force = false): void {
  if (!overlay || overlay.isDestroyed()) return
  const size = lyricSize()
  if (!force && size === lastSize) return
  lastSize = size
  overlay.webContents.send('overlay:size', size)
}

function persistBounds(): void {
  if (!overlay || overlay.isDestroyed()) return
  saveSettings({ lyricsOverlayBounds: overlay.getBounds() })
}

export function status(): OverlayStatus {
  const display = overlayDisplay()
  return {
    open: overlay !== null && !overlay.isDestroyed(),
    locked,
    size: lyricSize(),
    visible: Boolean(overlay && !overlay.isDestroyed() && overlay.isVisible()),
    showNext: display.showNext,
    showTranslation: display.showTranslation,
    align: display.align
  }
}

/** 桌面歌词显示偏好的当前值。 */
function overlayDisplay(): OverlayDisplay {
  const settings = loadSettings()
  return {
    showNext: settings.overlayNextLine !== false,
    showTranslation: settings.overlayTranslation !== false,
    align: settings.overlayAlign === 'left' ? 'left' : 'center'
  }
}

/**
 * 设置里改了「下一句 / 译文 / 对齐」之后立刻生效。
 *
 * 窗口不重开：把新的偏好推给歌词页，它自己条件渲染；再把状态广播回设置页。
 */
export function applyOverlayDisplaySetting(): void {
  if (overlay && !overlay.isDestroyed()) {
    overlay.webContents.send('overlay:display', overlayDisplay())
  }
  notifyStatus()
}

/** The size the strip should render at, read from the shared settings. */
function lyricSize(): number {
  const size = loadSettings().desktopLyricsSize
  return Math.min(LYRIC_SIZE_MAX, Math.max(LYRIC_SIZE_MIN, Math.round(size)))
}

/**
 * Change the strip's font size.
 *
 * The value lives in the main process because two windows need it: the settings
 * page writes it and the overlay renders it. Keeping it in the overlay's own
 * `localStorage` - as it was - meant the settings page could not see or change
 * it at all.
 */
export function setLyricSize(size: number): number {
  const next = Math.min(LYRIC_SIZE_MAX, Math.max(LYRIC_SIZE_MIN, Math.round(size)))
  saveSettings({ desktopLyricsSize: next })
  if (overlay && !overlay.isDestroyed()) {
    /*
     * A bigger font needs a taller window, and the extra room has to come from
     * above: growing downwards would push the strip onto the taskbar from the
     * position the user had already settled on.
     *
     * Only ever grows. A window the user pulled taller by hand keeps its height -
     * dragging is a deliberate act and silently undoing it on the next font nudge
     * would read as the resize not sticking.
     */
    const bounds = overlay.getBounds()
    const height = heightFor(next)
    if (height > bounds.height) {
      overlay.setBounds({ ...bounds, y: bounds.y + bounds.height - height, height })
    }
    overlay.webContents.send('overlay:size', next)
  }
  notifyStatus()
  return next
}

function open(): void {
  if (overlay && !overlay.isDestroyed()) {
    if (hiddenReasons.size === 0) overlay.showInactive()
    sendState()
    sendSize(true)
    notifyStatus()
    startFullscreenWatch(setOverlaySuppressedBySystem)
    return
  }

  const saved = loadSettings().lyricsOverlayBounds
  // A position saved before the strip grew a toolbar can be too short for the
  // words it now has to hold; keep the user's width and x/y, insist on the height.
  const bounds = clampBounds(
    saved ? { ...saved, height: Math.max(saved.height, heightFor(lyricSize())) } : defaultBounds()
  )

  overlay = new BrowserWindow({
    ...bounds,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    frame: false,
    transparent: true,
    // A transparent window still needs an explicit fully-transparent colour, or
    // Windows paints it black.
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: true,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
    title: 'Aurora 桌面歌词',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // The strip must keep updating while the player window is minimised.
      backgroundThrottling: false
    }
  })

  // 'screen-saver' is above full-screen apps, which is what a lyric overlay is
  // for. Plain alwaysOnTop is not enough over a full-screen video or game.
  overlay.setAlwaysOnTop(true, 'screen-saver')
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })

  applyLock()

  overlay.once('ready-to-show', () => {
    if (hiddenReasons.size === 0) overlay?.showInactive()
    sendState()
    sendClock()
    sendSize(true)
    notifyHover()
  })

  startHoverPolling()

  overlay.on('closed', () => {
    overlay = null
    hovering = false
    takingOver = null
    stopFullscreenWatch()
    hiddenReasons.delete('system')
    notifyStatus()
  })

  let saveTimer: NodeJS.Timeout | undefined
  const saveSoon = () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(persistBounds, 500)
  }
  overlay.on('moved', saveSoon)
  overlay.on('resized', saveSoon)
  overlay.on('show', notifyStatus)
  overlay.on('hide', notifyStatus)

  if (isDev) {
    void overlay.loadURL(`${DEV_URL}/overlay.html`)
  } else {
    // Same private-scheme reason as the main window.
    void overlay.loadURL(`${APP_ORIGIN}/overlay.html`)
  }

  notifyStatus()
  startFullscreenWatch(setOverlaySuppressedBySystem)
}

function close(): void {
  if (!overlay || overlay.isDestroyed()) {
    overlay = null
    stopFullscreenWatch()
    hiddenReasons.delete('system')
    notifyStatus()
    return
  }
  persistBounds()
  stopHoverPolling()
  stopFullscreenWatch()
  hiddenReasons.delete('system')
  overlay.destroy()
  overlay = null
  hovering = false
  notifyStatus()
}

export function toggleOverlay(force?: boolean): OverlayStatus {
  const want = force ?? !status().open
  if (want) open()
  else close()
  return status()
}

export function setLocked(next: boolean): boolean {
  locked = next
  /* 换锁定态时上一轮的「指针在控制条上」不再作数；立刻重算，别等 70ms。 */
  pointerInToolbar = false
  pollHoverOnce()
  notifyStatus()
  return locked
}

/**
 * 设置里「锁住时也能悬停」改过之后立刻生效。
 *
 * 不重开窗口：轮询本来就在跑，把状态压回未悬停、再算一次穿透就够了。
 */
export function applyOverlayHoverSetting(): void {
  /* 设置改过之后重算一次：关掉悬停就要立刻把控制条收回去。 */
  pointerInToolbar = false
  pollHoverOnce()
}

export function isLocked(): boolean {
  return locked
}

/**
 * The strip tells us when the pointer enters or leaves it.
 *
 * Only meaningful while locked - an unlocked window always takes the mouse.
 * Returns the state actually applied.
 */
function setHovering(next: boolean): boolean {
  if (hovering === next) return hovering
  hovering = next
  applyLock()
  notifyHover()
  return hovering
}

/** 工具栏那一块的矩形，锁定后只有它会接管鼠标。 */
export function setToolbarArea(rect: unknown): boolean {
  if (!rect || typeof rect !== 'object') return false
  const candidate = rect as Partial<{ x: number; y: number; width: number; height: number }>
  const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0)
  toolbarArea = {
    x: num(candidate.x),
    y: num(candidate.y),
    width: Math.max(1, num(candidate.width)),
    height: Math.max(1, num(candidate.height))
  }
  return true
}

/** 歌词文字那一块（窗口内坐标）。锁定时鼠标悬在字上也要穿透，所以它只影响控制条显不显示。 */
let hitArea: { x: number; y: number; width: number; height: number } | null = null
/** 控制条那一块：锁定时**只有这里**接管鼠标。 */
let toolbarArea: { x: number; y: number; width: number; height: number } | null = null
/** 这一次轮询里，指针是否落在控制条上。 */
let pointerInToolbar = false
export function setHitArea(rect: unknown): boolean {
  if (!rect || typeof rect !== 'object') return false
  const candidate = rect as Partial<{ x: number; y: number; width: number; height: number }>
  const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0)
  hitArea = {
    x: num(candidate.x),
    y: num(candidate.y),
    width: Math.max(1, num(candidate.width)),
    height: Math.max(1, num(candidate.height))
  }
  return true
}

/** Forward the current lyric state. Safe to call whether or not the window is open. */
export function pushOverlayState(state: OverlayState): void {
  latest = state
  sendState()
}

/** 推一次时钟锚点。窗口没开时只记下来，打开时补发。 */
export function pushOverlayClock(clock: OverlayClock): void {
  latestClock = clock
  sendClock()
}

/** Used while quitting, so the overlay does not outlive the app. */
export function destroyOverlay(): void {
  stopFullscreenWatch()
  if (overlay && !overlay.isDestroyed()) overlay.destroy()
  overlay = null
}
