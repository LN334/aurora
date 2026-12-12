import fs from "node:fs";
import path from "node:path";
import type { LocalTrack } from "./types";
import { writeCover } from "./covers";
import { isSystemPath } from "./guard";

const AUDIO = new Set([".mp3", ".flac", ".m4a", ".aac", ".wav", ".ogg", ".opus", ".wma", ".aiff", ".ape"]);

const MAX_FILES = 4000;
const MAX_DEPTH = 8;

function walk(root: string, dir: string, depth: number, out: string[]): void {
  if (depth > MAX_DEPTH || out.length >= MAX_FILES) return;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (out.length >= MAX_FILES) return;
    const name = entry.name;
    if (name.startsWith(".") || name === "node_modules" || name === "$RECYCLE.BIN") continue;
    const full = path.join(dir, name);
    if (entry.isDirectory()) {
      /* 自动往下扫时绕开系统目录：选了整个盘也不会把 Windows、Program Files 收进来。 */
      if (isSystemPath(full)) continue;
      walk(root, full, depth + 1, out);
    } else if (entry.isFile() && AUDIO.has(path.extname(name).toLowerCase())) {
      out.push(full);
    }
  }
}

/** 读一行的元数据；读不出来就用文件名兜底，不丢曲目。 */
async function parseOne(file: string, dir: string): Promise<LocalTrack> {
  const base = path.basename(file, path.extname(file));
  try {
    const { parseFile } = await import("music-metadata");
    const meta = await parseFile(file, { duration: true });
    const common = meta.common;
    const title = (common.title ?? "").trim() || base;
    const artist = (common.artist ?? common.albumArtist ?? "").trim() || "未知歌手";
    /* 大部分文件带一张嵌入封面；抽出来落到缓存目录，列表与播放条就能用真图。 */
    const picture = common.picture?.[0];
    const cover = picture ? writeCover(file, picture) : null;
    return {
      path: file,
      title,
      artist,
      album: (common.album ?? "").trim(),
      duration: Math.round(meta.format.duration ?? 0),
      dir,
      ...(cover ? { cover } : {}),
    };
  } catch {
    return { path: file, title: base, artist: "未知歌手", album: "", duration: 0, dir };
  }
}

export async function scanDir(root: string): Promise<LocalTrack[]> {
  const files: string[] = [];
  walk(root, root, 0, files);
  const out: LocalTrack[] = [];
  /* 串行解析：几千个文件并发读盘会把机械盘打死，而且这里不需要快。 */
  for (const file of files) {
    out.push(await parseOne(file, root));
  }
  return out;
}
