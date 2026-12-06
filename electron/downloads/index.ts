import { app, BrowserWindow, ipcMain, net, shell } from "electron";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { logLine } from "../app-log";
import { mediaUrlFor } from "../media/protocol";
import { callProvider } from "../providers/registry";
import type { ProviderId } from "../providers/types";
import { upstreamHeaders } from "../pure/remote-headers";

/**
 * 下载：把在线曲目落成文件，下次播放直接读本地。
 *
 * 与在线缓存分开：缓存是「听过就顺手留一份」、可随时清空；下载是用户点名要的，
 * 放在音乐文件夹里，应用不负责删。两条路都走主进程，渲染层碰不到磁盘路径。
 */

export type DownloadState = "pending" | "downloading" | "done" | "failed";

export interface DownloadRow {
  key: string;
  title: string;
  artist: string;
  file: string;
  bytes: number;
  state: DownloadState;
  error?: string;
  /** 完成时间，毫秒。 */
  at: number;
}

export interface DownloadRequest {
  key: string;
  provider: string;
  nativeId: string;
  title: string;
  artist: string;
}

const rowsFile = () => path.join(app.getPath("userData"), "downloads.json");

export function downloadsDir(): string {
  return path.join(app.getPath("music"), "Aurora");
}

/** 媒体协议按目录放行，不逐个登记文件——下载完不必再改白名单。 */
export function isDownloadPath(file: string): boolean {
  const root = path.normalize(downloadsDir()) + path.sep;
  return path.normalize(file).startsWith(root);
}

let rows: DownloadRow[] = load();
let running = false;

function load(): DownloadRow[] {
  try {
    const parsed = JSON.parse(fs.readFileSync(rowsFile(), "utf8")) as DownloadRow[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function save(): Promise<void> {
  try {
    await fsp.writeFile(rowsFile(), JSON.stringify(rows, null, 2), "utf8");
  } catch (error) {
    logLine("download", "写下载记录失败：" + String(error));
  }
}

function emit(): void {
  const snapshot = rows.slice();
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send("download:state", snapshot);
  }
}

export function downloadList(): DownloadRow[] {
  return rows.slice();
}

/** 本地文件地址；没有下载过就是 null。 */
export function localDownloadUrl(key: string): string | null {
  const row = rows.find((item) => item.key === key && item.state === "done");
  return row ? mediaUrlFor(row.file) : null;
}

export function startDownload(request: DownloadRequest): void {
  if (!request.key || !request.provider || !request.nativeId) return;
  const existing = rows.find((row) => row.key === request.key);
  if (existing && existing.state !== "failed") return;
  rows = rows.filter((row) => row.key !== request.key);
  rows.unshift({
    key: request.key,
    title: request.title,
    artist: request.artist,
    file: "",
    bytes: 0,
    state: "pending",
    at: 0,
  });
  emit();
  void pump();
}

async function pump(): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const next = rows.find((row) => row.state === "pending");
      if (!next) break;
      await downloadOne(next);
    }
  } finally {
    running = false;
  }
}

const EXT_BY_TYPE: Record<string, string> = {
  "audio/mpeg": ".mp3",
  "audio/flac": ".flac",
  "audio/x-flac": ".flac",
  "audio/mp4": ".m4a",
  "audio/aac": ".aac",
  "audio/ogg": ".ogg",
  "audio/wav": ".wav",
};

function extensionOf(url: URL, contentType: string | null): string {
  const fromPath = path.extname(url.pathname).toLowerCase();
  if (/^\.(mp3|flac|m4a|aac|ogg|wav)$/.test(fromPath)) return fromPath;
  const type = (contentType ?? "").split(";")[0].trim().toLowerCase();
  return EXT_BY_TYPE[type] ?? ".mp3";
}

/** 文件名只能自己拼：歌手名里带斜杠或冒号在 Windows 上会直接失败。 */
function safeName(text: string): string {
  return (
    text
      .replace(/[\\/:*?"<>|]/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120) || "未命名"
  );
}

async function uniquePath(target: string): Promise<string> {
  const dir = path.dirname(target);
  const ext = path.extname(target);
  const base = path.basename(target, ext);
  let candidate = target;
  for (let n = 2; ; n += 1) {
    try {
      await fsp.access(candidate);
      candidate = path.join(dir, base + " (" + n + ")" + ext);
    } catch {
      return candidate;
    }
  }
}

async function writeBody(
  body: AsyncIterable<Uint8Array>,
  file: string,
  onProgress: (written: number) => void,
): Promise<number> {
  const handle = await fsp.open(file, "w");
  let written = 0;
  try {
    for await (const chunk of body) {
      await handle.write(chunk);
      written += chunk.byteLength;
      onProgress(written);
    }
  } finally {
    await handle.close();
  }
  return written;
}

async function downloadOne(row: DownloadRow): Promise<void> {
  row.state = "downloading";
  row.bytes = 0;
  emit();
  let lastEmit = 0;
  try {
    const [provider, ...rest] = row.key.split(":");
    const res = await callProvider(provider as ProviderId, "stream", [
      rest.join(":"),
      { title: row.title, artist: row.artist },
    ]);
    if (!res.ok) throw new Error(res.message);
    const url = (res.data as { url?: string } | null)?.url;
    if (!url) throw new Error("没有拿到播放地址");

    const target = new URL(url);
    const fetched = await net.fetch(target.toString(), { headers: upstreamHeaders(target) });
    if (!fetched.ok || !fetched.body) throw new Error("下载失败（HTTP " + fetched.status + "）");

    const ext = extensionOf(target, fetched.headers.get("content-type"));
    const file = await uniquePath(
      path.join(downloadsDir(), safeName(row.artist + " - " + row.title) + ext),
    );
    await fsp.mkdir(path.dirname(file), { recursive: true });
    const bytes = await writeBody(fetched.body as unknown as AsyncIterable<Uint8Array>, file, (written) => {
      row.bytes = written;
      const now = Date.now();
      if (now - lastEmit > 250) {
        lastEmit = now;
        emit();
      }
    });

    row.file = file;
    row.bytes = bytes;
    row.state = "done";
    row.at = Date.now();
    logLine("download", "已下载 " + path.basename(file) + "（" + bytes + " 字节）");
  } catch (error) {
    row.state = "failed";
    row.error = error instanceof Error ? error.message : String(error);
    logLine("download", "下载失败 " + row.title + "：" + row.error);
  }
  await save();
  emit();
}

export async function removeDownload(key: string): Promise<boolean> {
  const row = rows.find((item) => item.key === key);
  if (!row) return false;
  if (row.file) {
    try {
      await fsp.rm(row.file, { force: true });
    } catch {
      /* 文件已经不在就算删掉了 */
    }
  }
  rows = rows.filter((item) => item.key !== key);
  await save();
  emit();
  return true;
}

export function initDownloadIpc(): void {
  ipcMain.handle("download:list", () => downloadList());
  ipcMain.handle("download:start", (_event, request: unknown) => {
    if (!request || typeof request !== "object") return false;
    startDownload(request as DownloadRequest);
    return true;
  });
  ipcMain.handle("download:local", (_event, key: unknown) =>
    typeof key === "string" ? localDownloadUrl(key) : null,
  );
  ipcMain.handle("download:remove", (_event, key: unknown) =>
    typeof key === "string" ? removeDownload(key) : false,
  );
  ipcMain.handle("download:openDir", async () => {
    await fsp.mkdir(downloadsDir(), { recursive: true });
    return shell.openPath(downloadsDir());
  });
  ipcMain.handle("download:reveal", (_event, key: unknown) => {
    const row = rows.find((item) => item.key === key);
    if (row?.file) shell.showItemInFolder(row.file);
  });
}
