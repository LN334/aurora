import { ipcMain } from "electron";
import { mediaCache } from "./index";
import { loadSettings, saveSettings } from "../settings";

/** 设置页要看的数字：条目数、占用、上限。 */
export function initCacheIpc(): void {
  ipcMain.handle("cache:stats", async () => {
    const stats = await mediaCache().stats();
    return { entries: stats.entries, bytes: stats.bytes, limitBytes: stats.limitBytes };
  });
  ipcMain.handle("cache:clear", async () => {
    await mediaCache().clear();
    return true;
  });
  ipcMain.handle("cache:setLimit", async (_e, megabytes: unknown) => {
    const value = typeof megabytes === "number" && Number.isFinite(megabytes) ? megabytes : 1024;
    const saved = saveSettings({ mediaCacheLimitMb: value });
    await mediaCache().setLimit(saved.mediaCacheLimitMb);
    return loadSettings().mediaCacheLimitMb;
  });
}
