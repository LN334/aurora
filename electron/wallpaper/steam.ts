import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { classifyKind, parseLibraryFolders, pickEntry, type WallpaperKind } from "./rules";

const APP_ID = "431960";
const CACHE_MS = 60_000;

export type WeProject = {
  id: string;
  dir: string;
  title: string;
  kind: WallpaperKind;
  entry: string | null;
  preview: string | null;
  pkg: string | null;
};

type Cache = { at: number; list: WeProject[] };
let cache: Cache | null = null;

function regQuery(key: string, name: string): string | null {
  try {
    const out = execFileSync("reg", ["query", key, "/v", name], { encoding: "utf8" });
    const m = /REG_[A-Z_]+\s+(.+)/.exec(out);
    return m ? m[1].trim() : null;
  } catch {
    return null;
  }
}

export function steamRoot(): string | null {
  const fromReg =
    regQuery("HKCU\\Software\\Valve\\Steam", "SteamPath") ??
    regQuery("HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam", "InstallPath");
  const candidates = [fromReg, "C:\\Program Files (x86)\\Steam", "C:\\Program Files\\Steam"].filter(
    (p): p is string => Boolean(p),
  );
  for (const p of candidates) {
    try {
      if (fs.statSync(p).isDirectory()) return p;
    } catch {
      /* try next */
    }
  }
  return null;
}

export function steamLibraries(): string[] {
  const root = steamRoot();
  if (!root) return [];
  const libs = [root];
  try {
    const vdf = fs.readFileSync(path.join(root, "steamapps", "libraryfolders.vdf"), "utf8");
    for (const p of parseLibraryFolders(vdf)) libs.push(p);
  } catch {
    /* no libraryfolders.vdf */
  }
  const seen = new Set<string>();
  return libs.filter((p) => {
    const k = p.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function isFile(p: string): boolean {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

export function readProject(dir: string, id: string): WeProject | null {
  let manifest: Record<string, unknown> = {};
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(path.join(dir, "project.json"), "utf8"));
    if (raw && typeof raw === "object") manifest = raw as Record<string, unknown>;
  } catch {
    /* manifest may be missing */
  }
  const titleRaw = typeof manifest.title === "string" ? manifest.title.trim() : "";
  const title = titleRaw || path.basename(dir);
  const declared = typeof manifest.type === "string" ? manifest.type : null;
  const file = typeof manifest.file === "string" ? manifest.file : null;
  const kind = classifyKind(declared, file);
  const entry = pickEntry(dir, [file, "index.html", "index.htm"], isFile);
  const preview = pickEntry(
    dir,
    [
      typeof manifest.preview === "string" ? manifest.preview : null,
      "preview.jpg",
      "preview.png",
      "preview.gif",
      "preview.webp",
    ],
    isFile,
  );
  const pkg = isFile(path.join(dir, "scene.pkg")) ? "scene.pkg" : null;

  if (kind === "video" && !entry) return null;
  if (kind === "web" && !entry) return null;

  return { id, dir, title, kind, entry, preview, pkg };
}

export function workshopProjects(force = false): WeProject[] {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.list;
  const list: WeProject[] = [];
  for (const lib of steamLibraries()) {
    const root = path.join(lib, "steamapps", "workshop", "content", APP_ID);
    let ids: string[];
    try {
      ids = fs.readdirSync(root).filter((n) => /^\d+$/.test(n));
    } catch {
      continue;
    }
    for (const wid of ids) {
      const project = readProject(path.join(root, wid), "we-" + wid);
      if (project) list.push(project);
    }
  }
  list.sort((a, b) => a.title.localeCompare(b.title, "zh"));
  cache = { at: Date.now(), list };
  return list;
}

export function isProjectDir(dir: string): boolean {
  return isFile(path.join(dir, "project.json"));
}

export function invalidateWorkshopCache(): void {
  cache = null;
}
