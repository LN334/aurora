import { app, ipcMain } from "electron";
import type { Dirent } from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { currentLogPath } from "./app-log";
import { mediaCache, mediaCacheDir } from "./cache";

/**
 * 「清理垃圾」：把日志、错误报告与各类缓存扫出来，一键删掉。
 *
 * 相当于 PCL 的那个清理：只碰「删了会自动重建、或者只在排错时才有用」的东西。
 * 登录凭据、设置、歌单、本地曲库一律不在名单里——重新登录和丢歌是两回事。
 */

export interface JunkItem {
  key: string;
  label: string;
  hint: string;
  bytes: number;
  count: number;
}

export interface JunkReport {
  items: JunkItem[];
  totalBytes: number;
}

export interface ClearResult {
  freedBytes: number;
  cleared: string[];
  failed: string[];
}

/**
 * Chromium 自己的缓存目录。
 *
 * 带 .bak 的那些是历史备份：Chromium 不会读，留着只是白占地方。
 */
const BROWSER_CACHES = [
  "Cache",
  "Code Cache",
  "GPUCache",
  "GrShaderCache",
  "ShaderCache",
  "DawnGraphiteCache",
  "DawnWebGPUCache",
  "GPUPersistentCache",
  "Cache.bak",
  "Code Cache.bak",
  "GPUCache.bak",
  "GrShaderCache.bak",
  "ShaderCache.bak",
  "DawnGraphiteCache.bak",
  "DawnWebGPUCache.bak",
];

/** 崩溃转储。Chromium 默认落在 Crashpad，Electron 老版本会直接写 crashDumps。 */
const CRASH_DIRS = ["Crashpad", "crashDumps"];

interface Size {
  bytes: number;
  count: number;
}

/** 递归量体积。文件数设上限：Chromium 缓存动辄上万条，别为几个数字卡住界面。 */
async function sizeOf(target: string): Promise<Size> {
  let bytes = 0;
  let count = 0;
  let budget = 40000;
  const stack = [target];
  while (stack.length > 0 && budget > 0) {
    const dir = stack.pop() as string;
    let entries: Dirent[] = [];
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        budget -= 1;
        try {
          const stat = await fsp.stat(full);
          bytes += stat.size;
          count += 1;
        } catch {
          /* 边写边删的临时文件，略过 */
        }
      }
    }
  }
  return { bytes, count };
}

/** 日志目录里的文件，外加启动探针留下的那一份。 */
async function logFiles(): Promise<string[]> {
  const root = app.getPath("userData");
  const files: string[] = [];
  try {
    const entries = await fsp.readdir(path.join(root, "logs"), { withFileTypes: true });
    for (const entry of entries) if (entry.isFile()) files.push(path.join(root, "logs", entry.name));
  } catch {
    /* 没有日志目录就是没有 */
  }
  files.push(path.join(root, "boot-probe.log"));
  return files;
}

/** 缓存目录里没下完的半首。整曲到齐才会改名，所以 .part 一定是断点。 */
async function partialFiles(): Promise<string[]> {
  try {
    const entries = await fsp.readdir(mediaCacheDir(), { withFileTypes: true });
    return entries.filter((entry) => entry.isFile() && entry.name.endsWith(".part")).map((entry) => path.join(mediaCacheDir(), entry.name));
  } catch {
    return [];
  }
}

async function sizeOfFiles(files: string[]): Promise<Size> {
  let bytes = 0;
  let count = 0;
  for (const file of files) {
    try {
      const stat = await fsp.stat(file);
      bytes += stat.size;
      count += 1;
    } catch {
      /* 已经不在了 */
    }
  }
  return { bytes, count };
}

export async function scanJunk(): Promise<JunkReport> {
  const root = app.getPath("userData");
  const cache = await mediaCache().stats();
  const items: JunkItem[] = [
    {
      key: "cache",
      label: "在线缓存",
      hint: "听过的歌的本机副本，删了下次重新下",
      bytes: cache.bytes,
      count: cache.entries,
    },
  ];

  let browser: Size = { bytes: 0, count: 0 };
  for (const name of BROWSER_CACHES) {
    const size = await sizeOf(path.join(root, name));
    browser = { bytes: browser.bytes + size.bytes, count: browser.count + size.count };
  }
  items.push({ key: "browser", label: "浏览器缓存", hint: "页面与脚本缓存，清完首次加载稍慢", bytes: browser.bytes, count: browser.count });

  const logs = await sizeOfFiles(await logFiles());
  items.push({ key: "logs", label: "日志", hint: "排错用；正在写的这份会留下", bytes: logs.bytes, count: logs.count });

  let crashes: Size = { bytes: 0, count: 0 };
  for (const name of CRASH_DIRS) {
    const size = await sizeOf(path.join(root, name));
    crashes = { bytes: crashes.bytes + size.bytes, count: crashes.count + size.count };
  }
  items.push({ key: "crashes", label: "错误报告", hint: "崩溃时留下的转储，反馈问题才需要", bytes: crashes.bytes, count: crashes.count });

  const partials = await sizeOfFiles(await partialFiles());
  items.push({ key: "partials", label: "未完成的缓存", hint: "下载中断留下的半首", bytes: partials.bytes, count: partials.count });

  return { items, totalBytes: items.reduce((sum, item) => sum + item.bytes, 0) };
}

/** 删目录；占着文件说明程序还在用，记下来继续删别的。 */
async function removeAll(target: string): Promise<boolean> {
  try {
    await fsp.rm(target, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

export async function clearJunk(keys: string[]): Promise<ClearResult> {
  const picked = new Set(keys);
  const before = await scanJunk();
  const cleared: string[] = [];
  const failed: string[] = [];
  let freedBytes = 0;

  const mark = (item: JunkItem | undefined, ok: boolean) => {
    if (!item) return;
    if (ok) {
      cleared.push(item.key);
      freedBytes += item.bytes;
    } else {
      failed.push(item.key);
    }
  };

  if (picked.has("cache")) {
    try {
      await mediaCache().clear();
      mark(before.items.find((item) => item.key === "cache"), true);
    } catch {
      mark(before.items.find((item) => item.key === "cache"), false);
    }
  }

  if (picked.has("browser")) {
    let ok = true;
    for (const name of BROWSER_CACHES) ok = (await removeAll(path.join(app.getPath("userData"), name))) && ok;
    mark(before.items.find((item) => item.key === "browser"), ok);
  }

  if (picked.has("logs")) {
    const keep = currentLogPath();
    let ok = true;
    for (const file of await logFiles()) {
      if (keep && path.resolve(file) === path.resolve(keep)) continue;
      try {
        await fsp.rm(file, { force: true });
      } catch {
        ok = false;
      }
    }
    mark(before.items.find((item) => item.key === "logs"), ok);
  }

  if (picked.has("crashes")) {
    let ok = true;
    for (const name of CRASH_DIRS) ok = (await removeAll(path.join(app.getPath("userData"), name))) && ok;
    mark(before.items.find((item) => item.key === "crashes"), ok);
  }

  if (picked.has("partials")) {
    let ok = true;
    for (const file of await partialFiles()) {
      try {
        await fsp.rm(file, { force: true });
      } catch {
        ok = false;
      }
    }
    mark(before.items.find((item) => item.key === "partials"), ok);
  }

  return { freedBytes, cleared, failed };
}

export function initCleanupIpc(): void {
  ipcMain.handle("app:junk-scan", () => scanJunk());
  ipcMain.handle("app:junk-clear", (_event, keys: string[]) => clearJunk(Array.isArray(keys) ? keys : []));
}
