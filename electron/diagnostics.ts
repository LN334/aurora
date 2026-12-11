import { app, ipcMain, shell } from "electron";
import type { Dirent } from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { currentLogPath } from "./app-log";
import { mediaCache, mediaCacheDir } from "./cache";
import { loadSettings } from "./settings";

export interface StorageItem {
  key: string;
  label: string;
  bytes: number;
}

export interface StorageReport {
  totalBytes: number;
  items: StorageItem[];
}

/** 应用自己管理的三个目录。除此之外的体积都算浏览器缓存与杂项。 */
const OWNED: { key: string; label: string; dir(): string }[] = [
  { key: "cache", label: "在线缓存", dir: mediaCacheDir },
  { key: "covers", label: "本地封面", dir: () => path.join(app.getPath("userData"), "localCovers") },
  { key: "logs", label: "日志", dir: () => path.join(app.getPath("userData"), "logs") },
];

/**
 * 递归统计目录占用。
 * 文件数设上限：Chromium 的 Cache 目录动辄上万条，设置页不能为了一串数字卡住。
 */
async function dirBytes(dir: string): Promise<number> {
  let total = 0;
  let budget = 20000;
  const stack = [dir];
  while (stack.length > 0 && budget > 0) {
    const current = stack.pop() as string;
    let entries: Dirent[] = [];
    try {
      entries = await fsp.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        stack.push(path.join(current, entry.name));
      } else if (entry.isFile()) {
        budget -= 1;
        try {
          total += (await fsp.stat(path.join(current, entry.name))).size;
        } catch {
          /* 边写边删的临时文件，略过 */
        }
        if (budget <= 0) break;
      }
    }
  }
  return total;
}

export async function storageReport(): Promise<StorageReport> {
  const root = app.getPath("userData");
  const [total, ...sizes] = await Promise.all([dirBytes(root), ...OWNED.map((item) => dirBytes(item.dir()))]);
  /*
   * 在线缓存按「已完成的整曲」报数，与清理弹窗同一口径。
   * 目录里还有没下完的半首，那部分算进「浏览器缓存与其他」，否则同一页两个
   * 在线缓存数字会差出几百兆，而「清除缓存」按哪一个都不对。
   */
  const cache = await mediaCache().stats();
  const items: StorageItem[] = OWNED.map((item, index) => ({
    key: item.key,
    label: item.label,
    bytes: item.key === "cache" ? cache.bytes : sizes[index] ?? 0,
  }));
  const known = items.reduce((sum, item) => sum + item.bytes, 0);
  items.push({ key: "other", label: "浏览器缓存与其他", bytes: Math.max(0, total - known) });
  return { totalBytes: total, items };
}

/**
 * 只报告会话文件在不在，不解析内容。
 * 诊断文件是给人贴进 issue 的，不能带 cookie 或 token。
 */
async function sessionSummary(): Promise<string[]> {
  let names: string[] = [];
  try {
    names = await fsp.readdir(app.getPath("userData"));
  } catch {
    return ["（数据目录读取失败）"];
  }
  const rows: [string, string][] = [
    ["网易云", "netease-session."],
    ["QQ 音乐", "qq-auth-sessions.json"],
    ["酷狗", "kugou-session."],
    ["汽水", "qishui-session."],
  ];
  return rows.map(([label, prefix]) => label + "：" + (names.some((n) => n.startsWith(prefix)) ? "有" : "无"));
}

async function tailLog(lineCount: number): Promise<string> {
  const file = currentLogPath();
  if (!file) return "（未启用日志）";
  try {
    const stat = await fsp.stat(file);
    const start = Math.max(0, stat.size - 64 * 1024);
    const handle = await fsp.open(file, "r");
    try {
      const buffer = Buffer.alloc(stat.size - start);
      await handle.read(buffer, 0, buffer.length, start);
      const lines = buffer.toString("utf8").split(/\r?\n/);
      return lines.slice(-lineCount).join("\n");
    } finally {
      await handle.close();
    }
  } catch {
    return "（日志读取失败）";
  }
}

async function buildReport(): Promise<string> {
  const settings = loadSettings();
  const cache = await mediaCache().stats();
  const storage = await storageReport();
  const lines: string[] = [
    "Aurora 诊断报告",
    "生成时间：" + new Date().toISOString(),
    "版本：" + app.getVersion(),
    "Electron：" + process.versions.electron + "  Chromium：" + process.versions.chrome + "  Node：" + process.versions.node,
    "系统：" + process.platform + " " + process.arch + "  " + os.release(),
    "",
    "启用的音源：" + (settings.enabledProviders.join("、") || "无"),
    "音质：" + settings.quality,
    "缓存上限：" + settings.mediaCacheLimitMb + " MB",
    "在线缓存：" + cache.entries + " 首，" + cache.bytes + " 字节",
    "",
    "存储：",
    ...storage.items.map((item) => "  " + item.label + "：" + item.bytes + " 字节"),
    "  合计：" + storage.totalBytes + " 字节",
    "",
    "会话文件：",
    ...(await sessionSummary()).map((row) => "  " + row),
    "",
    "最近日志：",
    await tailLog(120),
  ];
  return lines.join("\n");
}

export function initDiagnosticsIpc(): void {
  ipcMain.handle("app:storage", () => storageReport());
  ipcMain.handle("app:diagnostics", async () => {
    const text = await buildReport();
    const stamp = new Date()
      .toISOString()
      .replace(/[:.]/g, "-")
      .replace("T", "-")
      .slice(0, 19);
    const file = path.join(app.getPath("userData"), "diagnostics-" + stamp + ".txt");
    await fsp.writeFile(file, text, "utf8");
    shell.showItemInFolder(file);
    return file;
  });
}
