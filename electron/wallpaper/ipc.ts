import { dialog, ipcMain, shell } from "electron";
import { pathFor, scanDir, scanSteam } from "./registry";
import { invalidateWorkshopCache } from "./steam";
import { readConfig, writeConfig } from "./store";
import type { WallpaperConfig, WallpaperItem, WallpaperState } from "./types";

function buildState(): WallpaperState {
  const stored = readConfig();
  const items: WallpaperItem[] = [];
  const seen = new Set<string>();
  // 工坊在前：装了 Wallpaper Engine 的人，日常用的就是这些
  const all = [...scanSteam()];
  for (const dir of stored.dirs) all.push(...scanDir(dir));
  for (const it of all) {
    if (seen.has(it.id)) continue;
    seen.add(it.id);
    items.push(it);
  }
  // 壁纸文件被删或目录被移除后，activeId 指向的东西不再存在，顺手清掉。
  const activeId = items.some((i) => i.id === stored.activeId) ? stored.activeId : null;
  if (activeId !== stored.activeId) writeConfig({ ...stored, activeId });
  return { config: { ...stored, activeId }, items };
}

function patch(next: Partial<WallpaperConfig>): WallpaperConfig {
  return writeConfig({ ...readConfig(), ...next });
}

export function initWallpaperIpc() {
  ipcMain.handle("wallpaper:state", () => buildState());

  ipcMain.handle("wallpaper:refresh", () => {
    invalidateWorkshopCache();
    return buildState();
  });

  ipcMain.handle("wallpaper:addDir", async () => {
    const r = await dialog.showOpenDialog({
      title: "选择壁纸文件夹",
      properties: ["openDirectory"],
    });
    if (r.canceled || !r.filePaths[0]) return buildState();
    const dir = r.filePaths[0];
    const config = readConfig();
    if (!config.dirs.includes(dir)) patch({ dirs: [...config.dirs, dir] });
    return buildState();
  });

  ipcMain.handle("wallpaper:removeDir", (_e, dir: string) => {
    const config = readConfig();
    patch({ dirs: config.dirs.filter((d) => d !== dir) });
    return buildState();
  });

  ipcMain.handle("wallpaper:setActive", (_e, id: string | null) => {
    patch({ activeId: id });
    return buildState();
  });

  ipcMain.handle("wallpaper:setStyle", (_e, style: { dim?: number; blur?: number }) => {
    const config = readConfig();
    const dim = typeof style.dim === "number" ? Math.max(0, Math.min(100, style.dim)) : config.dim;
    const blur = typeof style.blur === "number" ? Math.max(0, Math.min(40, style.blur)) : config.blur;
    patch({ dim, blur });
    return buildState();
  });

  ipcMain.handle("wallpaper:reveal", (_e, id: string) => {
    // 工坊壁纸的 id 是工程目录，不在登记表里；退到它的 pkg / 入口文件
    let file = pathFor(id);
    if (!file) {
      const item = buildState().items.find((it) => it.id === id);
      file =
        (item?.pkgId ? pathFor(item.pkgId) : undefined) ??
        (item?.entryId ? pathFor(item.entryId) : undefined) ??
        (item?.previewId ? pathFor(item.previewId) : undefined);
    }
    if (file) shell.showItemInFolder(file);
    return Boolean(file);
  });
}
