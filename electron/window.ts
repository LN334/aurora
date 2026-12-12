import { app, BrowserWindow, screen, shell } from "electron";
import { join } from "node:path";
import {
  DEFAULT_WINDOW_STATE,
  loadWindowState,
  saveWindowState,
  type WindowState,
} from "./window-state";
import { applyZoom } from "./zoom";

/** 窗口图标与安装包图标共用 build/ 下那一份，避免两处各维护一个。 */
const ICON = join(__dirname, "../build/icon.png");

/**
 * 主窗的引用。
 *
 * 缩放、托盘气泡这类「作用于主界面」的操作不能拿 getAllWindows()[0] 猜——
 * 桌面歌词窗也是窗口，猜错了就把歌词放大了。
 */
let mainRef: BrowserWindow | null = null;

export function getMainWindow(): BrowserWindow | null {
  return mainRef && !mainRef.isDestroyed() ? mainRef : null;
}

export function createMainWindow(isDev: boolean): BrowserWindow {
  /* --win-size=1000x800 只为截图与窄屏排查，正常启动走默认尺寸。 */
  const sizeArg = process.argv.find((arg) => arg.startsWith("--win-size="));
  const [argW, argH] = (sizeArg?.split("=")[1] ?? "").split("x").map((n) => Number(n));
  /* 排查用的硬尺寸不许被记忆覆盖，也不许写回记忆，否则一次截图就把用户的窗口弄没了。 */
  const forced = Number.isFinite(argW) && argW >= 900 && Number.isFinite(argH) && argH >= 600;
  /* 截图与排查时改的尺寸不该记成用户的选择；--win-resize 是专门验记忆的开关，除外。 */
  const scratchRun =
    !process.argv.some((arg) => arg.startsWith("--win-resize=")) &&
    process.argv.some(
      (arg) => arg.startsWith("--capture=") || arg.startsWith("--size=") || arg.startsWith("--win-size="),
    );
  const saved: WindowState = forced
    ? DEFAULT_WINDOW_STATE
    : loadWindowState(app.getPath("userData"), screen.getAllDisplays().map((display) => display.workArea));
  const width = forced ? argW : saved.width;
  const height = forced ? argH : saved.height;
  const win = new BrowserWindow({
    icon: ICON,
    width,
    height,
    ...(saved.x !== undefined && saved.y !== undefined ? { x: saved.x, y: saved.y } : {}),
    minWidth: 960,
    minHeight: 620,
    show: false,
    frame: false,
    backgroundColor: "#08080b",
    titleBarStyle: "hidden",
    webPreferences: {
      preload: require("node:path").join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: true,
      // 界面里只有搜索框和几个设置输入框，英文拼写检查用不上，词典却是按进程加载的
      spellcheck: false,
      // 自己画的界面里没有「用户手势」这回事，自动播放由应用自己决定
      autoplayPolicy: "no-user-gesture-required",
    },
  });

  mainRef = win;
  win.on("closed", () => {
    if (mainRef === win) mainRef = null;
  });

  win.once("ready-to-show", () => {
    /* 最大化要在 show 之前定，否则先按小窗闪一下再撑开。 */
    if (saved.maximized) win.maximize();
    win.show();
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });

  /* 拖一次窗口会连发几十个 resize/move，攒到停手再落一次盘。
     最大化/全屏时要的是「还原后的尺寸」，所以用 getNormalBounds。 */
  const persist = () => {
    if (forced || scratchRun || win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
    const bounds = win.getNormalBounds();
    saveWindowState(app.getPath("userData"), {
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      maximized: win.isMaximized(),
    });
  };
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  const remember = () => {
    if (forced || scratchRun) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      persist();
    }, 500);
  };
  win.on("resize", remember);
  win.on("move", remember);
  win.on("maximize", remember);
  win.on("unmaximize", remember);
  win.on("close", () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    persist();
  });

  /* 缩放放在导航之前：页面一出来就是用户选的那档，不会先按 100% 画一帧再跳。 */
  applyZoom(win);

  /* --splash-hold：截图开屏用，让开屏停住不揭幕。 */
  const splashHold = process.argv.includes("--splash-hold");
  const splashQuery = splashHold ? "?splashHold=1" : "";

  if (isDev) {
    void win.loadURL("http://127.0.0.1:5173" + splashQuery);
    win.webContents.openDevTools({ mode: "detach" });
  } else {
    void win.loadURL("aurora-app://app/index.html" + splashQuery);
  }

  return win;
}
