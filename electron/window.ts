import { BrowserWindow, shell } from "electron";
import { join } from "node:path";

/** 窗口图标与安装包图标共用 build/ 下那一份，避免两处各维护一个。 */
const ICON = join(__dirname, "../build/icon.png");

export function createMainWindow(isDev: boolean): BrowserWindow {
  /* --win-size=1000x800 只为截图与窄屏排查，正常启动走默认尺寸。 */
  const sizeArg = process.argv.find((arg) => arg.startsWith("--win-size="));
  const [argW, argH] = (sizeArg?.split("=")[1] ?? "").split("x").map((n) => Number(n));
  const width = Number.isFinite(argW) && argW >= 900 ? argW : 1280;
  const height = Number.isFinite(argH) && argH >= 600 ? argH : 800;
  const win = new BrowserWindow({
    icon: ICON,
    width,
    height,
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

  win.once("ready-to-show", () => win.show());

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });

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
