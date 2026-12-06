import { app } from "electron";
import fs from "node:fs";
import path from "node:path";
import type { LocalLibrary, LocalTrack } from "./types";

const EMPTY: LocalLibrary = { dirs: [], tracks: [] };

function file(): string {
  return path.join(app.getPath("userData"), "localLibrary.json");
}

export function readLibrary(): LocalLibrary {
  try {
    const raw = JSON.parse(fs.readFileSync(file(), "utf8")) as Partial<LocalLibrary>;
    const dirs = Array.isArray(raw.dirs) ? raw.dirs.filter((d): d is string => typeof d === "string") : [];
    const tracks = Array.isArray(raw.tracks)
      ? raw.tracks.filter((t): t is LocalTrack => typeof t?.path === "string" && typeof t?.title === "string")
      : [];
    return { dirs, tracks: tracks.filter((t) => dirs.includes(t.dir)) };
  } catch {
    return { ...EMPTY };
  }
}

/** 先写临时文件再改名：中途断电不会留下半个 JSON。 */
export function writeLibrary(next: LocalLibrary): void {
  const target = file();
  const tmp = target + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(next, null, 1), "utf8");
  fs.renameSync(tmp, target);
}

/** 允许被播放的路径集合：只有库里出现过的文件能读盘。 */
export function libraryPaths(): Set<string> {
  return new Set(readLibrary().tracks.map((t) => path.normalize(t.path)));
}
