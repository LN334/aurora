import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import { DEFAULT_CONFIG, type WallpaperConfig } from "./types";

function configPath(): string {
  return path.join(app.getPath("userData"), "wallpaper.json");
}

export function readConfig(): WallpaperConfig {
  try {
    const raw = fs.readFileSync(configPath(), "utf8");
    const parsed = JSON.parse(raw) as Partial<WallpaperConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      dirs: Array.isArray(parsed.dirs) ? parsed.dirs.filter((d) => typeof d === "string") : [],
      activeId: typeof parsed.activeId === "string" ? parsed.activeId : null,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function writeConfig(next: WallpaperConfig): WallpaperConfig {
  const dir = path.dirname(configPath());
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(next, null, 2), "utf8");
  return next;
}
