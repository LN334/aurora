import { app, BrowserWindow, ipcMain } from "electron";
import { autoUpdater, type UpdateInfo } from "electron-updater";
import { boot } from "./boot";

export type UpdateState =
  | { status: "idle" }
  | { status: "disabled"; reason: string }
  | { status: "checking" }
  | { status: "available"; version: string; notes: string | null }
  | { status: "latest"; version: string }
  | { status: "downloading"; percent: number; transferred: number; total: number; bps: number }
  | { status: "ready"; version: string }
  | { status: "error"; message: string };

/** 覆盖更新源（自测或换镜像用）；默认读打包时写入的 app-update.yml。 */
const FEED = process.env.AURORA_UPDATE_URL ?? "";
const START_DELAY_MS = Number(process.env.AURORA_UPDATE_DELAY_MS) || 20_000;

let state: UpdateState = { status: "idle" };
let wired = false;

function broadcast(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send("update:state", state);
  }
}

/* 调试用：把当前状态吐给截图/探针脚本。 */
export function currentUpdateState(): UpdateState {
  return state;
}

function set(next: UpdateState): void {
  state = next;
  broadcast();
}

function notesOf(info: UpdateInfo): string | null {
  const raw = info.releaseNotes;
  if (typeof raw === "string") return raw.slice(0, 600);
  if (Array.isArray(raw) && raw.length > 0) {
    return raw
      .map((n) => (typeof n === "string" ? n : (n.note ?? "")))
      .join("\n")
      .slice(0, 600);
  }
  return null;
}

function reasonOf(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/\s+/g, " ").slice(0, 160);
}

async function check(): Promise<UpdateState> {
  if (state.status === "disabled") return state;
  if (state.status === "checking" || state.status === "downloading") return state;
  set({ status: "checking" });
  try {
    await autoUpdater.checkForUpdates();
  } catch (error) {
    set({ status: "error", message: "检查更新失败：" + reasonOf(error) });
    boot("update check failed: " + reasonOf(error));
  }
  return state;
}

async function download(): Promise<UpdateState> {
  if (state.status !== "available") return state;
  try {
    await autoUpdater.downloadUpdate();
  } catch (error) {
    set({ status: "error", message: "更新包下载失败：" + reasonOf(error) });
  }
  return state;
}

/** 启动后延迟检查一次：不跟开屏与首屏目录抢带宽。 */
export function initUpdater(): void {
  if (wired) return;
  wired = true;

  ipcMain.handle("update:get", () => state);
  ipcMain.handle("update:check", () => check());
  ipcMain.handle("update:download", () => download());
  ipcMain.handle("update:install", () => {
    if (state.status !== "ready") return false;
    setImmediate(() => autoUpdater.quitAndInstall(false, true));
    return true;
  });
  ipcMain.handle("app:version", () => app.getVersion());

  if (!app.isPackaged) {
    set({ status: "disabled", reason: "开发版不检查更新" });
    return;
  }

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  if (FEED) autoUpdater.setFeedURL({ provider: "generic", url: FEED });

  autoUpdater.on("checking-for-update", () => set({ status: "checking" }));
  autoUpdater.on("update-available", (info) => {
    boot("update available: " + info.version);
    set({ status: "available", version: info.version, notes: notesOf(info) });
  });
  autoUpdater.on("update-not-available", (info) => {
    set({ status: "latest", version: info.version });
  });
  autoUpdater.on("download-progress", (p) => {
    set({
      status: "downloading",
      percent: Math.max(0, Math.min(100, p.percent)),
      transferred: p.transferred,
      total: p.total,
      bps: p.bytesPerSecond,
    });
  });
  autoUpdater.on("update-downloaded", (info) => {
    boot("update downloaded: " + info.version);
    set({ status: "ready", version: info.version });
  });
  autoUpdater.on("error", (error) => {
    boot("update error: " + reasonOf(error));
    set({ status: "error", message: "更新失败：" + reasonOf(error) });
  });

  setTimeout(() => {
    void check();
  }, START_DELAY_MS);
}
