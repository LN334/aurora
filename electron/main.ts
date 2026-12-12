import { boot } from "./boot";
import { app, BrowserWindow, ipcMain, shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import { registerAppProtocol, serveAppProtocol } from "./protocol";
import { initWallpaperIpc, readConfig, scanDir, serveWallpaperProtocol, writeConfig } from "./wallpaper";
import { createMainWindow } from "./window";
import { callProvider } from "./providers";
import { initProviderIpc } from "./providers/ipc";
import { isSystemPath } from "./local/guard";
import { addLocalDirs, initLocalIpc } from "./local/ipc";
import { serveMediaProtocol } from "./media/protocol";
import { serveRemoteProtocol } from "./remote/protocol";
import { initSettingsIpc } from "./settings-ipc";
import { initCacheIpc } from "./cache/ipc";
import { initCleanupIpc } from "./cleanup";
import { initDiagnosticsIpc } from "./diagnostics";
import { initDownloadIpc } from "./downloads";
import { currentUpdateState, initUpdater } from "./updater";
import {
  closeLyricWindow,
  currentLyricWindow,
  initLyricWindow,
  lyricOpen,
  openLyricWindow,
  setLyricLockedForShot
} from "./lyric";
import { createTray, destroyTray, hasTray, installThumbar, refreshTrayMenu, showTrayBalloon, type MediaCommand } from "./tray";
import { loadSettings, saveSettings } from "./settings";
import { installProcessLogging, logDirectory, logLine, openAppLog } from "./app-log";
import { initSmtcIpc, startSmtc, stopSmtc } from "./smtc";
import { releasePowerBlocker } from "./power";

// 与旧版 Aurora 的 productName 相同，默认会共用 %APPDATA%\aurora-player，
// 两边的 settings.json、壁纸配置、缓存会互相覆盖。开发期必须先隔开。
app.setPath("userData", path.join(app.getPath("appData"), "Aurora2"));

/* 系统媒体控件按 AUMID 认人：与 native/smtc 的 helper 用同一个，音量弹窗里才显示 Aurora。 */
app.setAppUserModelId("com.aurora.player");
initSmtcIpc();

installProcessLogging();
openAppLog(path.join(app.getPath("userData"), "logs"), {
  version: app.getVersion(),
  electron: process.versions.electron,
  chromium: process.versions.chrome,
  node: process.versions.node,
  platform: process.platform + " " + process.arch,
  packaged: app.isPackaged,
  argv: process.argv.slice(1).join(" "),
});

boot("main-loaded");
/** 桌面歌词窗要把播放命令转回主窗，所以这里留一份主窗引用。 */
let mainWin: BrowserWindow | null = null;
/** 用户点了退出（托盘菜单、系统关窗）时为 true，close 不再拦。 */
let quitting = false;
/** 渲染层报告的播放状态，任务栏缩略图按钮据此换图标。 */
let playing = false;

function showWindow(): void {
  if (!mainWin || mainWin.isDestroyed()) return;
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show();
  mainWin.focus();
}

function toggleWindow(): void {
  if (!mainWin || mainWin.isDestroyed()) return;
  // 最小化也算「看不见」：点托盘应当把它叫回来，而不是再藏一次。
  if (mainWin.isVisible() && !mainWin.isMinimized()) mainWin.hide();
  else showWindow();
  refreshTrayMenu(trayHandlers());
}

function commandToPlayer(command: MediaCommand): void {
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("tray:command", command);
}

function trayHandlers() {
  return {
    toggleWindow,
    isWindowVisible: () =>
      Boolean(mainWin && !mainWin.isDestroyed() && mainWin.isVisible() && !mainWin.isMinimized()),
    command: commandToPlayer,
    lyricOpen,
    toggleLyric: () => {
      if (lyricOpen()) closeLyricWindow();
      else openLyricWindow();
    },
    quit: () => {
      quitting = true;
      app.quit();
    }
  };
}
const isDev = process.argv.includes("--dev");
const captureArg = process.argv.find((a) => a.startsWith("--capture="));
const capturePath = captureArg?.slice("--capture=".length);

// 必须在 app ready 之前声明协议特权。
registerAppProtocol();

ipcMain.on("win:minimize", (e) => BrowserWindow.fromWebContents(e.sender)?.minimize());
ipcMain.on("win:toggle-maximize", (e) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w) return;
  if (w.isMaximized()) w.unmaximize();
  else w.maximize();
});
ipcMain.on("win:close", (e) => BrowserWindow.fromWebContents(e.sender)?.close());
ipcMain.on("win:toggle-fullscreen", (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win) win.setFullScreen(!win.isFullScreen());
});

async function captureAndExit(win: BrowserWindow, out: string) {
  if (!win.webContents.isLoading()) {
    await new Promise((r) => setTimeout(r, 400));
  } else {
    await new Promise<void>((r) => win.webContents.once("did-finish-load", () => r()));
  }
  win.show();
  /* 验收用：--size=1180x820 把窗口改成指定尺寸，用来验窄窗下的栅格。 */
  const sizeArg = process.argv.find((a) => a.startsWith("--size="));
  if (sizeArg) {
    const [w, h] = sizeArg.slice("--size=".length).split("x").map(Number);
    if (w > 0 && h > 0) win.setSize(w, h, false);
  }
  /* 调试用：走一遍 resize → 延迟落盘，再读回 window-state.json，验窗口记忆这条链。 */
  const winResize = process.argv.find((a) => a.startsWith("--win-resize="))?.slice("--win-resize=".length);
  if (winResize) {
    const [rw, rh] = winResize.split("x").map(Number);
    if (rw > 0 && rh > 0) {
      win.setSize(rw, rh, false);
      await new Promise((r) => setTimeout(r, 900));
    }
    const stateFile = path.join(app.getPath("userData"), "window-state.json");
    fs.mkdirSync("shots", { recursive: true });
    fs.writeFileSync(
      "shots/win-state.json",
      fs.existsSync(stateFile) ? fs.readFileSync(stateFile, "utf-8") : "null",
      "utf-8",
    );
  }
  await new Promise((r) => setTimeout(r, 600));
  const VIEW_LABEL: Record<string, string> = {
    home: "现在",
    rank: "排行榜",
    liked: "我喜欢的",
    recent: "最近播放",
    playlists: "歌单",
    albums: "专辑",
    artists: "艺人",
    local: "本机",
    account: "账号",
  };
  const viewArg = process.argv.find((a) => a.startsWith("--view="));
  const viewKey = viewArg ? viewArg.split("=")[1] : null;
  if (viewKey && VIEW_LABEL[viewKey]) {
    const label = VIEW_LABEL[viewKey];
    await win.webContents.executeJavaScript(
      "(()=>{const b=[...document.querySelectorAll('.side-item')].find(e=>e.textContent.trim().startsWith(" +
        JSON.stringify(label) +
        "));b&&b.click();})()",
    );
    await new Promise((r) => setTimeout(r, 600));
  }
  if (process.argv.includes("--settings")) {
    await win.webContents.executeJavaScript(
      "(()=>{const b=[...document.querySelectorAll('.sidebar-foot .side-item')].find(e=>e.textContent.trim().startsWith('设置'));b&&b.click();})()",
    );
    await new Promise((r) => setTimeout(r, 400));
  }
  const sectionArg = process.argv.find((a) => a.startsWith("--section="));
  if (sectionArg) {
    const key = sectionArg.slice("--section=".length);
    await win.webContents.executeJavaScript(
      "(()=>{const b=document.querySelector('.sidebar [data-section=" + JSON.stringify(key) + "]');b&&b.click();})()",
    );
    await new Promise((r) => setTimeout(r, 500));
  }
  // 调试用：往搜索框灌一个词，等真实结果回来再截屏
  const searchArg = process.argv.find((a) => a.startsWith("--search="));
  if (searchArg) {
    const q = searchArg.slice("--search=".length);
    await win.webContents.executeJavaScript(
      "(()=>{const el=document.querySelector('.search input');if(!el)return 'no-input';" +
        "const setter=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;" +
        "setter.call(el," + JSON.stringify(q) + ");" +
        "el.dispatchEvent(new Event('input',{bubbles:true}));return 'ok';})()",
    );
    await new Promise((r) => setTimeout(r, 3000));
  }

  const clicks = process.argv.filter((a) => a.startsWith("--click="));
  for (const c of clicks) {
    const sel = c.slice("--click=".length);
    // 元素可能要等真接口回来才出现（榜单 chip 就是），先等再点
    for (let i = 0; i < 50; i += 1) {
      const hit = await win.webContents.executeJavaScript(
        "Boolean(document.querySelector(" + JSON.stringify(sel) + "))",
      );
      if (hit) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    await win.webContents.executeJavaScript(
      "document.querySelector(" + JSON.stringify(sel) + ")?.click()",
    );
    await new Promise((r) => setTimeout(r, 600));
  }
  // 有些面板要等慢接口（账号态、榜单），给个显式等待而不是靠固定 600ms
  const settleArg = process.argv.find((a) => a.startsWith("--settle="));
  if (settleArg) {
    await new Promise((r) => setTimeout(r, Number(settleArg.slice("--settle=".length)) || 0));
  }

  // 调试用：跑一段表达式，结果落盘（Windows 拿不到 stdout）
  const evalArg =
    process.argv.find((a) => a.startsWith("--eval=")) ??
    process.argv.find((a) => a.startsWith("--eval-file="));
  if (evalArg) {
    const code = evalArg.startsWith("--eval-file=")
      ? fs.readFileSync(evalArg.slice("--eval-file=".length), "utf8")
      : evalArg.slice("--eval=".length);
    let value: unknown;
    try {
      value = await win.webContents.executeJavaScript(code, true);
    } catch (err) {
      value = { error: String(err) };
    }
    fs.mkdirSync("shots", { recursive: true });
    fs.writeFileSync("shots/eval.json", JSON.stringify(value, null, 2), "utf8");
  }

  const scrollArg = process.argv.find((a) => a.startsWith("--scroll="));
  if (scrollArg) {
    const top = Number(scrollArg.split("=")[1]) || 0;
    await win.webContents.executeJavaScript(
      "(()=>{const m=document.querySelector('.main');if(m)m.scrollTop=" + top + ";})()",
    );
    await new Promise((r) => setTimeout(r, 350));
  }
  // 调试用：等某个元素出现（真接口回来前截屏只会拍到「正在取榜…」）
  const awaitArg = process.argv.find((a) => a.startsWith("--await="));
  if (awaitArg) {
    const sel = awaitArg.slice("--await=".length);
    for (let i = 0; i < 50; i += 1) {
      const hit = await win.webContents.executeJavaScript(
        "Boolean(document.querySelector(" + JSON.stringify(sel) + "))",
      );
      if (hit) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  // 调试用：等页面里的图片全部落地（真封面要下几十张，固定等待会拍到灰块）
  if (process.argv.includes("--wait-images")) {
    for (let i = 0; i < 60; i += 1) {
      const pending = await win.webContents.executeJavaScript(
        "(()=>[...document.images].filter((im)=>!im.complete||im.naturalWidth===0).length)()",
      );
      if (pending === 0) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  // 调试用：截桌面歌词窗（它是独立窗口，主窗的 capturePage 拍不到）。
  /* 调试用：把 updater 当前状态写盘（打包版才不是 disabled）。 */
  const updateStatePath = process.argv.find((a) => a.startsWith("--update-state="))?.slice("--update-state=".length);
  if (updateStatePath) {
    await new Promise((r) => setTimeout(r, 4200));
    fs.writeFileSync(updateStatePath, JSON.stringify(currentUpdateState()));
  }

  /* 调试用：主窗进/退全屏，记录歌词窗是否跟着藏起来。 */
  const lyricFs = process.argv.find((a) => a.startsWith("--lyric-fs="))?.slice("--lyric-fs=".length);
  if (lyricFs) {
    openLyricWindow();
    await new Promise((r) => setTimeout(r, 1400));
    const before = currentLyricWindow()?.isVisible() ?? false;
    const listeners = win.listenerCount("enter-full-screen");
    win.setFullScreen(true);
    await new Promise((r) => setTimeout(r, 900));
    const during = currentLyricWindow()?.isVisible() ?? false;
    const fsDuring = win.isFullScreen();
    await new Promise((r) => setTimeout(r, 900));
    const during2 = currentLyricWindow()?.isVisible() ?? false;
    win.setFullScreen(false);
    await new Promise((r) => setTimeout(r, 1400));
    const after = currentLyricWindow()?.isVisible() ?? false;
    fs.writeFileSync(lyricFs, JSON.stringify({ before, during, during2, after, fsDuring, listeners }));
  }

  /* 调试用：把歌词窗挪到指定位置，触发 moved 事件，验证位置记忆。 */
  const lyricMove = process.argv.find((a) => a.startsWith("--lyric-move="))?.slice("--lyric-move=".length);
  if (lyricMove) {
    const [mx, my] = lyricMove.split(",").map(Number);
    if (Number.isFinite(mx) && Number.isFinite(my)) {
      openLyricWindow();
      await new Promise((r) => setTimeout(r, 900));
      currentLyricWindow()?.setPosition(Math.round(mx), Math.round(my));
      await new Promise((r) => setTimeout(r, 700));
    }
  }

  const lyricShot = process.argv.find((a) => a.startsWith("--lyric-shot="))?.slice("--lyric-shot=".length);
  if (lyricShot) {
    openLyricWindow();
    await new Promise((r) => setTimeout(r, 2200));
    if (!process.argv.includes("--lyric-locked")) setLyricLockedForShot(false);
    await new Promise((r) => setTimeout(r, 400));
    const lw = currentLyricWindow();
    if (lw) {
      const png = await lw.webContents.capturePage();
      fs.writeFileSync(lyricShot, png.toPNG());
      fs.mkdirSync("shots", { recursive: true });
      fs.writeFileSync("shots/lyric-bounds.json", JSON.stringify(lw.getBounds()));
    }
  }

  // 调试用：先截一张「早」的，等一段时间再截 --capture 那张，用来证明动画在动。
  const shot2 = process.argv.find((a) => a.startsWith("--shot2="))?.slice("--shot2=".length);
  if (shot2) {
    const after = Number(process.argv.find((a) => a.startsWith("--shot2-after="))?.split("=")[1]) || 2500;
    await new Promise((r) => setTimeout(r, after));
    fs.mkdirSync("shots", { recursive: true });
    fs.writeFileSync(shot2, (await win.webContents.capturePage()).toPNG());
  }
  const img = await win.webContents.capturePage();
  fs.writeFileSync(out, img.toPNG());
  app.exit(0);
}

/**
 * 调试参数跳过单实例锁。
 *
 * 这些分支只在 argv 带了调试开关时执行（主进程直调一次就 exit），但锁设在
 * argv 判断之前：桌面上留着一个没关的实例时，调试永远只会静默退出一次。跳过
 * 锁的只有这两个开关，正常启动仍然单实例。
 */
const debugRun =
  process.argv.includes("--no-single-instance") ||
  process.argv.some((arg) => arg.startsWith("--provider-test=") || arg.startsWith("--qr-flow="));

if (!debugRun && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // 再点一次桌面快捷方式（或 exe）时把主窗口叫回来。窗口可能已经收进托盘
  // （close 走的是 win.hide()），对隐藏窗口 restore() 与 focus() 都不生效，
  // 必须 show()——否则看上去像点了没反应。
  app.on("second-instance", () => {
    showWindow();
  });

  app.whenReady().then(async () => {
    boot("ready");
    logLine("app", "ready");
    serveAppProtocol();
    boot("app-protocol-ready");
    // 调试用：把指定目录挂进壁纸库并选中第一张，省得每回手动点。
    const wpdir = process.argv.find((a) => a.startsWith("--wpdir="))?.slice("--wpdir=".length);
    if (wpdir) {
      const config = readConfig();
      const dirs = config.dirs.includes(wpdir) ? config.dirs : [...config.dirs, wpdir];
      const first = scanDir(wpdir)[0];
      writeConfig({ ...config, dirs, activeId: first?.id ?? config.activeId });
    }
    // 调试用：把指定目录直接挂进本机库（跳过文件选择框）。
    // 这是自动入口，系统目录一律不收：C:\Windows\Media 那批提示音就是这么混进来的。
    // 手动「添加文件夹」不受此限，用户点哪个就扫哪个。
    const localDir = process.argv.find((a) => a.startsWith("--local-dir="))?.slice("--local-dir=".length);
    if (localDir && !isSystemPath(localDir)) {
      await addLocalDirs([localDir]).catch(() => undefined);
    }
    serveWallpaperProtocol();
    serveMediaProtocol();
    serveRemoteProtocol();
    initWallpaperIpc();
    initLocalIpc();
    initProviderIpc();
    initSettingsIpc();
    initCacheIpc();
    initDiagnosticsIpc();
    initCleanupIpc();
    initDownloadIpc();
    initUpdater();
    initLyricWindow(() => mainWin);
    createTray(trayHandlers());
    ipcMain.on("tray:playing", (_e, value: unknown) => {
      playing = value === true;
      if (mainWin && !mainWin.isDestroyed()) installThumbar(mainWin, playing, commandToPlayer);
    });
    /* 开机自启只对装好的应用有意义：开发态注册的是 electron.exe，注册进去是噪音。 */
    ipcMain.handle("app:autostart", (_e, value: unknown) => {
      if (typeof value === "boolean" && app.isPackaged) {
        app.setLoginItemSettings({ openAtLogin: value, path: process.execPath });
      }
      return {
        supported: app.isPackaged,
        openAtLogin: app.isPackaged ? app.getLoginItemSettings().openAtLogin : false,
      };
    });
    // 关于页要能把自己的数据目录打开，用户才好清缓存/备份
    ipcMain.handle("app:openUserData", () => shell.openPath(app.getPath("userData")));
    ipcMain.handle("app:openLogs", () => {
      const dir = logDirectory();
      return dir ? shell.openPath(dir) : Promise.resolve("no-log-dir");
    });
    /* 渲染层的报错也进同一份日志：用户只看得到一个白屏，主进程这边才有上下文。 */
    ipcMain.handle("app:log", (_e, scope: unknown, message: unknown) => {
      const tag = typeof scope === "string" ? scope.slice(0, 32) : "renderer";
      logLine(tag, typeof message === "string" ? message : String(message));
    });
    ipcMain.handle("app:openExternal", (_e, url: unknown) => {
      if (typeof url === "string" && /^https:\/\//.test(url)) void shell.openExternal(url);
    });

    // 调试用：在主进程里直接调一次 provider，结果写文件后退出。
    // Windows 下 stdout 常拿不到，所以落盘。
    const providerTest = process.argv.find((a) => a.startsWith("--provider-test="))?.slice("--provider-test=".length);
    if (providerTest) {
      const [provider, method, ...rest] = providerTest.split(",");
      // 参数里出现合法 JSON 就当作对象/数组传下去：取流要 meta，命令行只能给字符串。
      const args = rest.map((arg) => {
        try {
          return JSON.parse(arg) as unknown;
        } catch {
          return arg;
        }
      });
      const result = await callProvider(provider as never, method, args);
      fs.mkdirSync("shots", { recursive: true });
      fs.writeFileSync(
        "shots/provider-test.json",
        JSON.stringify(result, null, 2),
        "utf8",
      );
      app.exit(0);
      return;
    }
    // 调试用：同一进程里跑一遍「取二维码 → 轮询一次」，验登录链路（跨进程会丢会话）。
    const qrFlow = process.argv.find((a) => a.startsWith("--qr-flow="))?.slice("--qr-flow=".length);
    if (qrFlow) {
      type Qr = { key: string; image: string };
      const rawStart = (await callProvider(qrFlow as never, "qrStart", [])) as {
        ok: boolean;
        data?: Qr;
        code?: string;
        message?: string;
      };
      const key = rawStart.ok && rawStart.data ? rawStart.data.key : "";
      await new Promise((r) => setTimeout(r, 1500));
      const poll = key ? await callProvider(qrFlow as never, "qrPoll", [key]) : null;
      fs.mkdirSync("shots", { recursive: true });
      fs.writeFileSync(
        "shots/qr-flow.json",
        JSON.stringify(
          {
            start:
              rawStart.ok && rawStart.data
                ? { ok: true, key: key.slice(0, 8), imgLen: rawStart.data.image.length }
                : rawStart,
            poll,
          },
          null,
          2,
        ),
        "utf8",
      );
      app.exit(0);
      return;
    }
    boot("creating-window");
    const win = createMainWindow(isDev);
    mainWin = win;
    startSmtc(win);
    installThumbar(win, playing, commandToPlayer);
    win.on("close", (event) => {
      if (quitting || !hasTray() || !loadSettings().closeToTray) return;
      event.preventDefault();
      win.hide();
      refreshTrayMenu(trayHandlers());
      if (!loadSettings().trayHintShown) {
        saveSettings({ trayHintShown: true });
        showTrayBalloon("Aurora 仍在运行", "窗口已收进托盘，点击托盘图标可以叫回来。");
      }
    });
    boot("window-created");
    // 调试用：证明「关窗进托盘」——记一次状态，模拟点关闭，再记一次。
    const trayProbe = process.argv.find((a) => a.startsWith("--tray-probe="))?.slice("--tray-probe=".length);
    if (trayProbe) {
      setTimeout(() => {
        const before = {
          hasTray: hasTray(),
          visible: mainWin?.isVisible() ?? null,
          closeToTray: loadSettings().closeToTray
        };
        mainWin?.close();
        setTimeout(() => {
          const after = { hasTray: hasTray(), visible: mainWin?.isVisible() ?? null };
          fs.writeFileSync(trayProbe, JSON.stringify({ before, after }, null, 2), "utf8");
          quitting = true;
          app.exit(0);
        }, 1500);
      }, 2500);
      return;
    }
    /* 调试用：跑一段时间后 dump 各进程内存与渲染端计数，用来找内存大户。 */
    const memProbe = process.argv.find((a) => a.startsWith("--mem-probe="))?.slice("--mem-probe=".length);
    if (memProbe) {
      const waitMs = Number(process.argv.find((a) => a.startsWith("--mem-after="))?.split("=")[1]) || 9000;
      setTimeout(() => {
        void (async () => {
          const metrics = app.getAppMetrics().map((metric) => ({ ...metric }));
          const mainUsage = { ...process.memoryUsage() };
          const renderers: unknown[] = [];
          for (const probeWin of BrowserWindow.getAllWindows()) {
            const info = await probeWin.webContents
              .executeJavaScript(
                "(() => ({ url: location.href, heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null, totalHeapMB: performance.memory ? +(performance.memory.totalJSHeapSize / 1048576).toFixed(1) : null, nodes: document.getElementsByTagName('*').length, images: document.images.length, loadedImgs: [...document.images].filter((im) => im.complete && im.naturalWidth > 0).length, resources: performance.getEntriesByType('resource').length }))()",
              )
              .catch(() => null);
            renderers.push({ id: probeWin.id, visible: probeWin.isVisible(), info });
          }
          fs.mkdirSync("shots", { recursive: true });
          fs.writeFileSync(memProbe, JSON.stringify({ metrics, renderers, mainUsage }, null, 2), "utf8");
          quitting = true;
          app.exit(0);
        })();
      }, waitMs);
      return;
    }
    win.webContents.on("did-fail-load", (_e, code, desc, url) => {
      boot("did-fail-load " + code + " " + desc + " " + url);
      logLine("window", "did-fail-load " + code + " " + desc + " " + url);
    });
    win.webContents.on("render-process-gone", (_e, d) => {
      boot("render-gone " + JSON.stringify(d));
      logLine("window", "render-gone " + JSON.stringify(d));
    });
    if (capturePath) void captureAndExit(win, capturePath);
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) mainWin = createMainWindow(isDev);
    });
  });

  app.on("before-quit", () => {
    quitting = true;
  });
  app.on("will-quit", () => {
    stopSmtc();
    destroyTray();
    releasePowerBlocker();
  });
  app.on("window-all-closed", () => {
    // 有托盘时关闭窗口只是收起来，真正退出走托盘菜单。
    if (process.platform !== "darwin" && !hasTray()) app.quit();
  });
}
