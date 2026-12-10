import path from "node:path";

/*
 * 系统目录黑名单：本地库扫描一律绕开这些位置。
 * 起因：Windows 自带的提示音就在 C:\Windows\Media 下（Alarm01.wav 之类），
 * 一旦被「添加文件夹」或整盘扫描收进来，本机页就冒出几十首「未知歌手 0:06」，
 * 既是噪音又可能误播。边界放在扫描层，所有入口都过这一道。
 */

/** 名称命中即跳过，不管在哪个盘、哪一层。 */
const BLOCK_NAMES = new Set([
  "windows",
  "program files",
  "program files (x86)",
  "programdata",
  "appdata",
  "$recycle.bin",
  "system volume information",
  "recovery",
  "perflogs",
  "windowsapps",
  "winsxs",
]);

let roots: string[] | null = null;

/** 环境变量给出的系统根，比较前统一解析为绝对路径并转小写。 */
function systemRoots(): string[] {
  if (roots) return roots;
  const env = (key: string) => (process.env[key] ?? "").trim();
  const out: string[] = [];
  const push = (p: string) => {
    if (!p) return;
    try {
      out.push(path.resolve(p).toLowerCase());
    } catch {
      /* 非法路径忽略 */
    }
  };
  push(env("SystemRoot"));
  push(env("windir"));
  push(env("ProgramFiles"));
  push(env("ProgramFiles(x86)"));
  push(env("ProgramW6432"));
  push(env("ProgramData"));
  push(env("APPDATA"));
  push(env("LOCALAPPDATA"));
  const home = env("USERPROFILE");
  if (home) push(path.join(home, "AppData"));
  roots = [...new Set(out)];
  return roots;
}

/** 这个路径是否属于系统目录（含其下所有子目录）。盘根本身不算。 */
export function isSystemPath(target: string): boolean {
  if (!target) return false;
  let p: string;
  try {
    p = path.resolve(target).toLowerCase();
  } catch {
    return false;
  }
  for (const root of systemRoots()) {
    if (p === root || p.startsWith(root + path.sep)) return true;
  }
  /* 逐段比：非系统盘上的同名目录（D:\Windows）与任何层级的 AppData、$Recycle.Bin 都算。 */
  return p.split(path.sep).some((seg) => BLOCK_NAMES.has(seg));
}
