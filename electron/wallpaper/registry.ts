import fs from "node:fs";
import path from "node:path";
import { isProjectDir, readProject, workshopProjects, type WeProject } from "./steam";
import type { WallpaperItem, WallpaperKind } from "./types";

const IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".bmp"]);
const VIDEO_EXT = new Set([".mp4", ".webm", ".mov", ".m4v"]);

/** 扫描结果只活在主进程里：渲染层永远拿不到真实路径，只能拿 id。 */
const byId = new Map<string, string>();

function hashId(p: string): string {
  let h = 2166136261;
  for (let i = 0; i < p.length; i++) {
    h ^= p.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36) + p.length.toString(36);
}

export function kindOf(file: string): WallpaperKind | null {
  const ext = path.extname(file).toLowerCase();
  if (IMAGE_EXT.has(ext)) return "image";
  if (VIDEO_EXT.has(ext)) return "video";
  return null;
}

export function pathFor(id: string): string | undefined {
  return byId.get(id);
}

export function idFor(file: string): string {
  const id = hashId(file);
  byId.set(id, file);
  return id;
}

function sizeOf(file: string): number {
  try {
    return fs.statSync(file).size;
  } catch {
    return 0;
  }
}

/** 一个 Wallpaper Engine 工程变成一条壁纸项；预览、入口、scene.pkg 各自一个 id。 */
function itemOfProject(project: WeProject): WallpaperItem {
  const at = (rel: string | null) => (rel ? idFor(path.join(project.dir, rel)) : null);
  return {
    id: project.id,
    name: project.title,
    kind: project.kind,
    size: sizeOf(path.join(project.dir, project.pkg ?? project.entry ?? "project.json")),
    origin: "we",
    previewId: at(project.preview),
    entryId: at(project.entry),
    pkgId: at(project.pkg),
  };
}

/** Steam 创意工坊里已订阅的壁纸。 */
export function scanSteam(): WallpaperItem[] {
  return workshopProjects().map(itemOfProject);
}

/** 把一个目录下的壁纸列出来；深度 3，跳过隐藏目录与 node_modules。 */
export function scanDir(root: string, depth = 3): WallpaperItem[] {
  const out: WallpaperItem[] = [];
  const walk = (dir: string, left: number) => {
    if (left < 0) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        // 松散 WE 工程整体算一条，别把里面的 mp4 当普通视频再列一遍
        if (isProjectDir(full)) {
          const project = readProject(full, idFor(full));
          if (project) out.push(itemOfProject(project));
          continue;
        }
        walk(full, left - 1);
        continue;
      }
      const kind = kindOf(full);
      if (!kind) continue;
      const size = sizeOf(full);
      if (!size) continue;
      out.push({
        id: idFor(full),
        name: path.basename(full),
        kind,
        size,
        origin: "dir",
        previewId: null,
        entryId: null,
        pkgId: null,
      });
    }
  };
  walk(root, depth);
  const seen = new Set<string>();
  return out
    .filter((it) => (seen.has(it.id) ? false : (seen.add(it.id), true)))
    .sort((a, b) => a.name.localeCompare(b.name, "zh-Hans-CN"));
}
