import type { BrowserWindow } from "electron";
import { loadSettings, ZOOM_LEVELS } from "./settings";

/**
 * 界面缩放。
 *
 * 用 webContents.setZoomFactor 而不是给根元素加 transform：前者连滚动条、
 * 命中测试与原生控件一起缩放，后者只会把排版放大、把点击区域留在原地。
 *
 * 取值必须落在 ZOOM_LEVELS 里，设置文件是手可编辑的 JSON，不能信。
 */
export function applyZoom(win: BrowserWindow | null): void {
  if (!win || win.isDestroyed()) return;
  const factor = loadSettings().zoomFactor;
  const level = ZOOM_LEVELS.includes(factor) ? factor : 1;
  win.webContents.setZoomFactor(level);
}
