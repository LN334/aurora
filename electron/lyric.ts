import { app, BrowserWindow, ipcMain, screen } from "electron";
import fs from "node:fs";
import { join } from "node:path";
import { pollHover, type Box } from "./pure/overlay-hit";
import { loadSettings, saveSettings } from "./settings";

/**
 * 桌面歌词窗。
 *
 * 设计只有两条：
 *  - **锁定**（默认）时整窗穿透，连歌词文字也不算，绝不吃掉本该落到下层应用的点击；
 *    开着「悬停接管」时，只有控制条那一块能接鼠标，才点得到解锁。
 *  - **解锁**时整窗可交互，能拖、能调字号、能切歌。
 *
 * 鼠标判定走 `pure/overlay-hit` 的纯函数（有单测）：上一版把判定写死在主进程里，
 * 一个 if 短路就让整段变死代码，锁上后再也点不到解锁。
 */
const WIDTH = 760;
const HEIGHT = 152;
const POLL_MS = 100;

export interface OverlayWord {
  t: number;
  end: number;
  text: string;
}

export interface OverlayLine {
  t: number;
  end: number;
  text: string;
  /** 译文；没有就是 undefined —— 不写空串，快照能省一点。 */
  trans?: string;
  /** 逐字时间轴。空数组表示这行只能整行推。 */
  words: OverlayWord[];
}

export interface OverlaySnapshot {
  lines: OverlayLine[];
  title: string;
  artist: string;
  duration: number;
  accent: string;
}

export interface OverlayClock {
  position: number;
  playing: boolean;
}

export interface OverlayStatus {
  open: boolean;
  locked: boolean;
}

let win: BrowserWindow | null = null;
let getMain: () => BrowserWindow | null = () => null;
/**
 * 设置文件在主进程 setPath(userData) 之后才指向正确目录；模块加载阶段读会读到别处，
 * 所以这里先留空，第一次真正用到时再读，并由 setLocked 覆盖。
 */
let locked: boolean | null = null;

function lockedNow(): boolean {
  if (locked === null) locked = loadSettings().lyricLocked;
  return locked;
}
/** 字号与译文开关随窗口打开下发；改设置时由 settings-ipc 再推一次。 */
export interface OverlayPrefs {
  size: number;
  translation: boolean;
}
/** 时钟里已经加上这个偏移，窗口拿到的是「视觉位置」。 */
let offsetSec = 0;
let hoverControls = true;
let hovering = false;
let hitArea: Box | null = null;
let toolbarArea: Box | null = null;
let timer: NodeJS.Timeout | null = null;
/* 窗口可能晚于播放打开，留一份最新的快照与时钟，加载完补发。 */
let cachedSnapshot: OverlaySnapshot | null = null;
let cachedClock: OverlayClock | null = null;

/*
 * 位置要记住，否则每次开窗都回到默认那条线，多屏用户尤其别扭。
 * 只存左上角：尺寸固定，逻辑坐标由 Electron 自己按缩放折算。
 */
interface LyricPrefs {
  x: number | null;
  y: number | null;
}

let prefs: LyricPrefs = { x: null, y: null };
let prefsTimer: NodeJS.Timeout | null = null;

function prefsFile(): string {
  return join(app.getPath("userData"), "lyric.json");
}

function readPrefs(): LyricPrefs {
  try {
    const raw = JSON.parse(fs.readFileSync(prefsFile(), "utf8")) as Partial<LyricPrefs>;
    const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
    return { x: num(raw.x), y: num(raw.y) };
  } catch {
    return { x: null, y: null };
  }
}

function savePrefs() {
  try {
    fs.writeFileSync(prefsFile(), JSON.stringify(prefs));
  } catch {
    /* 位置存不下来不该影响播放，静默即可 */
  }
}

/** 窗口至少有一半落在某个屏幕的可用区里才恢复，否则回默认位置。 */
function onScreen(x: number, y: number): boolean {
  return screen.getAllDisplays().some((display) => {
    const area = display.workArea;
    const overlapX = Math.max(0, Math.min(x + WIDTH, area.x + area.width) - Math.max(x, area.x));
    const overlapY = Math.max(0, Math.min(y + HEIGHT, area.y + area.height) - Math.max(y, area.y));
    return overlapX * overlapY > (WIDTH * HEIGHT) / 2;
  });
}

const isDev = () => Boolean(process.env.VITE_DEV_SERVER_URL) || process.argv.includes("--dev");
const appUrl = () => (isDev() ? "http://127.0.0.1:5173/lyric.html" : "aurora-app://app/lyric.html");

function status(): OverlayStatus {
  return { open: Boolean(win && !win.isDestroyed()), locked: lockedNow() };
}

function lyricPrefs(): OverlayPrefs {
  const value = loadSettings();
  offsetSec = value.lyricOffsetSec;
  return { size: value.lyricSize, translation: value.lyricTranslation };
}

/** 设置页改了字号/译文/偏移：下次时钟与窗口都要用新值。 */
export function refreshLyricPrefs(): void {
  const prefs = lyricPrefs();
  if (win && !win.isDestroyed()) win.webContents.send("lyric:prefs", prefs);
}

function broadcastStatus() {
  const main = getMain();
  if (main && !main.isDestroyed()) main.webContents.send("lyric:status", status());
  if (win && !win.isDestroyed()) win.webContents.send("lyric:status", status());
}

function rect(value: unknown): Box | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<Box>;
  const num = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? n : null);
  const x = num(raw.x);
  const y = num(raw.y);
  const width = num(raw.width);
  const height = num(raw.height);
  if (x === null || y === null || width === null || height === null) return null;
  return { x, y, width, height };
}

function applyMouse(takeOver: boolean) {
  if (!win || win.isDestroyed()) return;
  win.setIgnoreMouseEvents(!takeOver, { forward: true });
}

function stopPoll() {
  if (timer) clearInterval(timer);
  timer = null;
  hovering = false;
}

function startPoll() {
  if (timer) return;
  timer = setInterval(() => {
    if (!win || win.isDestroyed()) return;
    const bounds = win.getBounds();
    const windows: Box = { x: 0, y: 0, width: bounds.width, height: bounds.height };
    const result = pollHover({
      locked: lockedNow(),
      hoverControls,
      point: screen.getCursorScreenPoint(),
      origin: { x: bounds.x, y: bounds.y },
      windowBox: windows,
      hitArea,
      toolbarArea,
    });
    applyMouse(result.takeOver);
    if (result.hovering !== hovering) {
      hovering = result.hovering;
      win.webContents.send("lyric:hover", result.hovering);
    }
  }, POLL_MS);
}

function openWindow() {
  /* 主窗未必在 init 时就绪，开窗时再补挂一次；重复挂由 WeakSet 挡住。 */
  watchFullscreen(getMain());
  if (win && !win.isDestroyed()) {
    win.showInactive();
    return;
  }
  if (win && !win.isDestroyed()) {
    win.showInactive();
    return;
  }
  const area = screen.getPrimaryDisplay().workArea;
  const home = {
    x: Math.round(area.x + (area.width - WIDTH) / 2),
    y: area.y + area.height - 220,
  };
  const restored = prefs.x !== null && prefs.y !== null && onScreen(prefs.x, prefs.y);
  win = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    x: restored ? prefs.x! : home.x,
    y: restored ? prefs.y! : home.y,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    alwaysOnTop: true,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });
  win.setAlwaysOnTop(true, "screen-saver");
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.once("ready-to-show", () => win?.showInactive());
  win.on("moved", () => {
    const [x, y] = win?.getPosition() ?? [0, 0];
    prefs = { x, y };
    if (prefsTimer) clearTimeout(prefsTimer);
    prefsTimer = setTimeout(savePrefs, 400);
  });
  /* 关窗前再读一次：moved 在部分平台上不会因程序化移动触发，关窗这一步兜住。 */
  win.on("close", () => {
    const [x, y] = win?.getPosition() ?? [0, 0];
    prefs = { x, y };
    if (prefsTimer) clearTimeout(prefsTimer);
    savePrefs();
  });
  win.on("closed", () => {
    win = null;
    stopPoll();
    broadcastStatus();
  });
  win.webContents.on("did-finish-load", () => {
    win?.webContents.send("lyric:prefs", lyricPrefs());
    if (cachedSnapshot) win?.webContents.send("lyric:snapshot", cachedSnapshot);
    if (cachedClock) win?.webContents.send("lyric:clock", cachedClock);
  });
  void win.loadURL(appUrl());
  applyMouse(false);
  startPoll();
  broadcastStatus();
}

function closeWindow() {
  if (win && !win.isDestroyed()) win.close();
  win = null;
  stopPoll();
  broadcastStatus();
}

function sanitize(value: unknown): OverlaySnapshot | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<OverlaySnapshot>;
  const ms = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : 0;
  const lines: OverlayLine[] = [];
  if (Array.isArray(raw.lines)) {
    for (const item of raw.lines.slice(0, 2000)) {
      if (!item || typeof item !== "object") continue;
      const line = item as Partial<OverlayLine>;
      if (typeof line.text !== "string") continue;
      const t = ms(line.t);
      const words: OverlayWord[] = [];
      if (Array.isArray(line.words)) {
        for (const rawWord of line.words.slice(0, 400)) {
          if (!rawWord || typeof rawWord !== "object") continue;
          const word = rawWord as Partial<OverlayWord>;
          if (typeof word.text !== "string") continue;
          words.push({ t: ms(word.t), end: Math.max(ms(word.t), ms(word.end)), text: word.text.slice(0, 200) });
        }
      }
      lines.push({
        t,
        end: Math.max(t, ms(line.end)),
        text: line.text.slice(0, 400),
        trans: typeof line.trans === "string" && line.trans.trim() ? line.trans.slice(0, 400) : undefined,
        words,
      });
    }
  }
  const text = (v: unknown, limit: number) => (typeof v === "string" ? v.slice(0, limit) : "");
  return {
    lines,
    title: text(raw.title, 200),
    artist: text(raw.artist, 200),
    duration: typeof raw.duration === "number" && Number.isFinite(raw.duration) ? Math.max(0, raw.duration) : 0,
    accent: text(raw.accent, 32),
  };
}

/** 调试与托盘复用：直接开窗，不经过渲染层的开关。 */
export function openLyricWindow() {
  openWindow();
}

export function currentLyricWindow(): BrowserWindow | null {
  return win;
}

/** 托盘菜单用：关掉歌词窗。 */
export function closeLyricWindow() {
  closeWindow();
}

/** 托盘菜单用：歌词窗现在是不是开着。 */
export function lyricOpen(): boolean {
  return win !== null && !win.isDestroyed();
}

/** 调试截图用：解锁后条才有底色，锁定态的透明底在图上是一片白。 */
export function setLyricLockedForShot(value: boolean) {
  locked = value;
  if (win && !win.isDestroyed()) win.webContents.send("lyric:status", status());
}

/**
 * 主窗进全屏（看视频、全屏播放页）时把歌词藏起来：它一直是置顶且跨全屏可见的，
 * 不藏就会盖在画面正中。退出全屏再放回来。
 */
const watched = new WeakSet<BrowserWindow>();

export function watchFullscreen(main: BrowserWindow | null): void {
  if (!main || main.isDestroyed() || watched.has(main)) return;
  watched.add(main);
  main.on("enter-full-screen", () => {
    if (win && !win.isDestroyed()) win.hide();
  });
  main.on("leave-full-screen", () => {
    if (win && !win.isDestroyed()) win.showInactive();
  });
}

export function initLyricWindow(mainGetter: () => BrowserWindow | null) {
  getMain = mainGetter;
  prefs = readPrefs();
  watchFullscreen(mainGetter());

  ipcMain.handle("lyric:toggle", () => {
    if (win && !win.isDestroyed()) {
      closeWindow();
      return false;
    }
    openWindow();
    return true;
  });
  ipcMain.handle("lyric:state", () => status());
  /* 页面挂载晚于 did-finish-load 的情况：让它自己来要一份。 */
  ipcMain.handle("lyric:snapshot-get", () => cachedSnapshot);
  ipcMain.handle("lyric:setLocked", (_e, value: unknown) => {
    locked = value !== false;
    hoverControls = true;
    saveSettings({ lyricLocked: locked });
    broadcastStatus();
    return locked;
  });
  ipcMain.on("lyric:close", () => closeWindow());
  ipcMain.on("lyric:hitArea", (_e, value: unknown) => {
    hitArea = rect(value);
  });
  ipcMain.on("lyric:toolbarArea", (_e, value: unknown) => {
    toolbarArea = rect(value);
  });
  ipcMain.on("lyric:push", (_e, value: unknown) => {
    const snapshot = sanitize(value);
    if (!snapshot) return;
    cachedSnapshot = snapshot;
    if (!win || win.isDestroyed()) return;
    win.webContents.send("lyric:snapshot", snapshot);
  });
  ipcMain.on("lyric:clock", (_e, value: unknown) => {
    if (!win || win.isDestroyed()) return;
    if (!value || typeof value !== "object") return;
    const raw = value as Partial<OverlayClock>;
    const base = typeof raw.position === "number" && Number.isFinite(raw.position) ? Math.max(0, raw.position) : 0;
    /*
     * 偏移在这里加：歌词窗只认「视觉位置」，不再自己算一份。
     *
     * 时钟两端都是秒（主窗发 quarter/4，桌面窗按秒外推、拿它比歌词时间轴），
     * 这里曾经乘了 1000——设置里调 0.5 秒，桌面歌词会直接 +500 秒跳到全曲最后
     * 一句，而详情页是对的，看起来像「桌面歌词坏了」。
     */
    const position = Math.max(0, base + offsetSec);
    cachedClock = { position, playing: raw.playing === true };
    win.webContents.send("lyric:clock", cachedClock);
  });
  /* 桌面窗上的播放命令转给主窗，不另开一套播放语义。 */
  ipcMain.on("lyric:command", (_e, command: unknown) => {
    if (typeof command !== "string") return;
    if (!["toggle", "next", "prev"].includes(command)) return;
    const main = getMain();
    if (main && !main.isDestroyed()) main.webContents.send("lyric:command", command);
  });
}
