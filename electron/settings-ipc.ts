import { app, BrowserWindow, dialog, ipcMain } from "electron";
import fs from "node:fs/promises";
import { join } from "node:path";
import { loadSettings, saveSettings, type AppSettings } from "./settings";
import { refreshLyricPrefs } from "./lyric";
import { refreshPowerBlocker } from "./power";
import { getMainWindow } from "./window";
import { applyZoom } from "./zoom";

function focused(): BrowserWindow | null {
  return BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0] ?? null;
}

export function initSettingsIpc(): void {
  ipcMain.handle("settings:get", () => loadSettings());

  ipcMain.handle("settings:patch", (_event, patch: Partial<AppSettings>) => {
    if (!patch || typeof patch !== "object") return loadSettings();
    const value = saveSettings(patch);
    /* 字号、译文、歌词偏移是桌面歌词窗在用的，主窗存完要推过去。 */
    refreshLyricPrefs();
    /* 缩放与睡眠开关是即时生效的：等下次重启才变，用户会以为开关坏了。 */
    applyZoom(getMainWindow());
    refreshPowerBlocker();
    return value;
  });

  /** 导出成一份 JSON：换机器、重装、排查问题时都能把设置带走。 */
  ipcMain.handle("settings:export", async () => {
    const win = focused();
    const options = {
      title: "导出设置",
      defaultPath: join(app.getPath("documents"), "aurora-settings.json"),
      filters: [{ name: "JSON", extensions: ["json"] }],
    };
    const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return null;
    await fs.writeFile(result.filePath, JSON.stringify(loadSettings(), null, 2), "utf8");
    return result.filePath;
  });

  /** 导入：过了 sanitize 再落盘，陌生字段与非法值都不会写进设置。 */
  ipcMain.handle("settings:import", async () => {
    const win = focused();
    const options = {
      title: "导入设置",
      properties: ["openFile" as const],
      filters: [{ name: "JSON", extensions: ["json"] }],
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    const raw: unknown = JSON.parse(await fs.readFile(result.filePaths[0], "utf8"));
    if (!raw || typeof raw !== "object") return null;
    const value = saveSettings(raw as Partial<AppSettings>);
    refreshLyricPrefs();
    return value;
  });
}
