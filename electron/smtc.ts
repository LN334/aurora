import { app, BrowserWindow, ipcMain, net } from "electron";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { logLine } from "./app-log";
import { decodeMediaId } from "./media/protocol";
import { syncPowerBlocker } from "./power";

/**
 * 原生 SMTC 宿主进程。
 *
 * Chromium 自己的 Media Session 只够让系统认得「有个媒体在放」，
 * 音量弹窗里的进程名、封面、拖动条都不受控。这里按网易云的做法，
 * 用一个 .NET Framework 的小 EXE 持有 Windows.Media.SystemMediaTransportControls，
 * 与主程序共用 AUMID com.aurora.player；主进程负责起停、把渲染层的状态喂进去、
 * 再把系统发来的按钮/拖动/倍速/随机/循环转回渲染层。
 */

export type SmtcState = {
  title: string;
  artist: string;
  album: string;
  cover: string | null;
  status: "playing" | "paused" | "stopped";
  canPlay: boolean;
  canPause: boolean;
  canNext: boolean;
  canPrev: boolean;
  shuffle: boolean;
  repeat: "off" | "all" | "one";
  rate: number;
};

export type SmtcEvent =
  | { t: "ready" }
  | { t: "error"; message: string }
  | { t: "button"; button: string }
  | { t: "seek"; position: number }
  | { t: "rate"; rate: number }
  | { t: "shuffle"; enabled: boolean }
  | { t: "repeat"; mode: "off" | "all" | "one" };

let child: ChildProcessWithoutNullStreams | null = null;
let target: BrowserWindow | null = null;
let quitting = false;
let restarts = 0;
let buffer = "";
let coverSeq = 0;
const coverCache = new Map<string, string>();

function helperPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, "smtc", "SmtcHelper.exe")
    : path.join(app.getAppPath(), "native", "smtc", "publish", "SmtcHelper.exe");
}

export function startSmtc(win: BrowserWindow): void {
  target = win;
  if (child) return;
  const exe = helperPath();
  if (!fs.existsSync(exe)) {
    logLine("smtc", "helper 不存在，跳过原生媒体控件：" + exe);
    return;
  }
  const proc = spawn(exe, [], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  child = proc;
  proc.stdout.setEncoding("utf8");
  proc.stdout.on("data", (chunk: string) => {
    buffer += chunk;
    let index = buffer.indexOf("\n");
    while (index >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (line) dispatch(line);
      index = buffer.indexOf("\n");
    }
  });
  proc.stderr.setEncoding("utf8");
  proc.stderr.on("data", (chunk: string) => logLine("smtc", String(chunk).trim()));
  proc.on("error", (err) => logLine("smtc", "启动失败：" + err.message));
  proc.on("exit", (code) => {
    child = null;
    buffer = "";
    if (quitting) return;
    logLine("smtc", "helper 退出，code=" + code);
    /* 只重起几次：helper 自己崩通常是系统层问题，反复拉起没有意义。 */
    if (restarts < 3) {
      restarts += 1;
      setTimeout(() => {
        if (!quitting && target) startSmtc(target);
      }, 800);
    }
  });
}

function dispatch(line: string): void {
  let event: SmtcEvent;
  try {
    event = JSON.parse(line) as SmtcEvent;
  } catch {
    logLine("smtc", "无法解析 helper 输出：" + line.slice(0, 200));
    return;
  }
  if (event.t === "ready") {
    logLine("smtc", "helper ready");
    return;
  }
  if (event.t === "error") {
    logLine("smtc", "helper 报错：" + event.message);
    return;
  }
  if (target && !target.isDestroyed()) target.webContents.send("smtc:event", event);
}

/** 把封面换成 helper 能读的本地文件：网络图先落到临时目录，本地库直接解码路径。 */
async function coverFile(url: string | null): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith("aurora-media://media/")) {
    try {
      return decodeMediaId(url.slice("aurora-media://media/".length));
    } catch {
      return null;
    }
  }
  if (!/^https?:/i.test(url)) return null;
  const cached = coverCache.get(url);
  if (cached) return cached;
  const ext = url.split("?")[0].endsWith(".png") ? ".png" : ".jpg";
  const file = path.join(
    app.getPath("temp"),
    "aurora-smtc",
    createHash("sha1").update(url).digest("hex") + ext,
  );
  try {
    if (!fs.existsSync(file)) {
      const res = await net.fetch(url);
      if (!res.ok) return null;
      const bytes = Buffer.from(await res.arrayBuffer());
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      await fs.promises.writeFile(file, bytes);
    }
    coverCache.set(url, file);
    return file;
  } catch (err) {
    logLine("smtc", "封面下载失败：" + (err instanceof Error ? err.message : String(err)));
    return null;
  }
}

async function pushState(raw: SmtcState): Promise<void> {
  const seq = ++coverSeq;
  const cover = await coverFile(raw.cover);
  /* 期间又切了歌：这次结果作废，避免封面滞后于标题。 */
  if (seq !== coverSeq) return;
  const payload = JSON.stringify({ ...raw, cover });
  const proc = child;
  if (!proc || proc.killed || !proc.stdin.writable) return;
  try {
    proc.stdin.write(payload + "\n");
  } catch (err) {
    logLine("smtc", "写入失败：" + (err instanceof Error ? err.message : String(err)));
  }
}

export function initSmtcIpc(): void {
  ipcMain.on("smtc:state", (_event, state: SmtcState) => {
    /* 播放状态是渲染层唯一会主动报的那份真值，系统休眠闸门就挂在它上面，
       不再另开一条只有播放会用的通道。 */
    syncPowerBlocker(state.status === "playing");
    void pushState(state);
  });
}

export function stopSmtc(): void {
  quitting = true;
  const proc = child;
  child = null;
  if (!proc) return;
  try {
    proc.stdin.write('{"t":"quit"}\n');
    proc.stdin.end();
  } catch {
    /* 已经退了 */
  }
  const timer = setTimeout(() => {
    if (!proc.killed) proc.kill();
  }, 800);
  timer.unref?.();
}
