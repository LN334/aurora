import { dialog, ipcMain, shell } from "electron";
import { scanDir } from "./scan";
import { readLibrary, writeLibrary } from "./store";
import type { LocalLibrary } from "./types";
import { invalidateMediaCache } from "../media/protocol";

function dedupe(lib: LocalLibrary): LocalLibrary {
  const seen = new Set<string>();
  const tracks = lib.tracks.filter((t) => {
    if (seen.has(t.path)) return false;
    seen.add(t.path);
    return true;
  });
  return { dirs: lib.dirs, tracks };
}

async function scanAll(dirs: string[]): Promise<LocalLibrary> {
  const tracks = [];
  for (const dir of dirs) {
    tracks.push(...(await scanDir(dir)));
  }
  return dedupe({ dirs, tracks });
}

/** 加目录并只扫新目录：已扫过的不重扫，加一个目录不会拖慢几十秒。 */
export async function addLocalDirs(paths: string[]): Promise<LocalLibrary> {
  const lib = readLibrary();
  const dirs = [...lib.dirs];
  for (const dir of paths) {
    if (!dirs.includes(dir)) dirs.push(dir);
  }
  const next = dedupe({ dirs, tracks: lib.tracks.filter((t) => dirs.includes(t.dir)) });
  for (const dir of paths) {
    if (lib.dirs.includes(dir)) continue;
    next.tracks.push(...(await scanDir(dir)));
  }
  invalidateMediaCache();
  writeLibrary(next);
  return next;
}

export function removeLocalDir(dir: string): LocalLibrary {
  const lib = readLibrary();
  const dirs = lib.dirs.filter((d) => d !== dir);
  const next = dedupe({ dirs, tracks: lib.tracks.filter((t) => t.dir !== dir) });
  invalidateMediaCache();
  writeLibrary(next);
  return next;
}

export async function rescanLocal(): Promise<LocalLibrary> {
  const lib = readLibrary();
  const next = await scanAll(lib.dirs);
  invalidateMediaCache();
  writeLibrary(next);
  return next;
}

export function initLocalIpc(): void {
  ipcMain.handle("local:state", () => readLibrary());

  ipcMain.handle("local:addDir", async () => {
    const picked = await dialog.showOpenDialog({
      title: "选择音乐文件夹",
      properties: ["openDirectory", "multiSelections"],
    });
    if (picked.canceled || picked.filePaths.length === 0) return readLibrary();
    return addLocalDirs(picked.filePaths);
  });

  ipcMain.handle("local:removeDir", (_event, dir: string) => removeLocalDir(dir));
  ipcMain.handle("local:rescan", () => rescanLocal());

  ipcMain.handle("local:reveal", (_event, file: string) => {
    if (typeof file === "string" && file) shell.showItemInFolder(file);
  });
}
