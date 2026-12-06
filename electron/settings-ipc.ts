import { ipcMain } from "electron";
import { loadSettings, saveSettings, type AppSettings } from "./settings";

export function initSettingsIpc(): void {
  ipcMain.handle("settings:get", () => loadSettings());

  ipcMain.handle("settings:patch", (_event, patch: Partial<AppSettings>) => {
    if (!patch || typeof patch !== "object") return loadSettings();
    return saveSettings(patch);
  });
}
