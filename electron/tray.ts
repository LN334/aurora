import {
  app,
  Menu,
  nativeImage,
  nativeTheme,
  Tray,
  type BrowserWindow,
  type MenuItemConstructorOptions,
  type NativeImage
} from "electron";
import path from "node:path";

/**
 * 系统托盘与任务栏缩略图工具栏。
 *
 * 图标放在 assets/icons（随应用一起打包），不是 build/：后者只在打包时被
 * electron-builder 读取，运行时取不到，托盘会是一个空槽。
 */

export type MediaCommand = "toggle" | "next" | "prev";

export interface TrayHandlers {
  toggleWindow(): void;
  isWindowVisible(): boolean;
  command(command: MediaCommand): void;
  /** 桌面歌词是否开着，菜单里要显示勾选状态。 */
  lyricOpen(): boolean;
  toggleLyric(): void;
  quit(): void;
}

const iconFile = (name: string): string => path.join(app.getAppPath(), "assets", "icons", name);

function loadIcon(name: string): NativeImage {
  const image = nativeImage.createFromPath(iconFile(name));
  if (image.isEmpty()) {
    // 空图渲染成一个看不见的图标，出了问题很难从运行中的应用看出来。
    console.error("[aurora] icon missing or unreadable:", iconFile(name));
  }
  return image;
}

let tray: Tray | null = null;

/**
 * Windows 不会给托盘图做反色，浅色任务栏上的白图标会消失，反之亦然。
 * 按系统主题选图，主题变化时重设。
 */
function trayImage(): NativeImage {
  return loadIcon(nativeTheme.shouldUseDarkColors ? "tray.png" : "tray-dark.png");
}

export function refreshTrayMenu(handlers: TrayHandlers): void {
  if (!tray) return;
  const template: MenuItemConstructorOptions[] = [
    { label: "播放 / 暂停", click: () => handlers.command("toggle") },
    { label: "上一首", click: () => handlers.command("prev") },
    { label: "下一首", click: () => handlers.command("next") },
    { type: "separator" },
    {
      label: "桌面歌词",
      type: "checkbox",
      checked: handlers.lyricOpen(),
      click: () => {
        handlers.toggleLyric();
        // 勾选状态由主进程决定，点完重画一次，别让菜单自己猜。
        refreshTrayMenu(handlers);
      }
    },
    {
      label: handlers.isWindowVisible() ? "隐藏窗口" : "显示窗口",
      click: () => {
        handlers.toggleWindow();
        refreshTrayMenu(handlers);
      }
    },
    { type: "separator" },
    { label: "退出 Aurora", click: () => handlers.quit() }
  ];
  tray.setContextMenu(Menu.buildFromTemplate(template));
}

export function createTray(handlers: TrayHandlers): Tray {
  tray = new Tray(trayImage());
  tray.setToolTip("Aurora");
  tray.on("click", () => handlers.toggleWindow());
  refreshTrayMenu(handlers);
  nativeTheme.on("updated", () => tray?.setImage(trayImage()));
  return tray;
}

/** 窗口收进托盘时说一句，别让它凭空消失。用系统气泡而不是应用内提示：
 * 提示画在那个刚被藏起来的窗口里，用户看不见。 */
export function showTrayBalloon(title: string, content: string): void {
  if (!tray || tray.isDestroyed()) return;
  tray.displayBalloon({ title, content, iconType: "info", noSound: true });
}

export function hasTray(): boolean {
  return tray !== null && !tray.isDestroyed();
}

export function destroyTray(): void {
  tray?.destroy();
  tray = null;
}

/** 任务栏缩略图下方的传输按钮。 */
export function installThumbar(
  window: BrowserWindow,
  playing: boolean,
  onCommand: (command: MediaCommand) => void
): void {
  if (window.isDestroyed()) return;
  window.setThumbarButtons([
    { tooltip: "上一首", icon: loadIcon("thumb-prev.png"), click: () => onCommand("prev") },
    {
      tooltip: playing ? "暂停" : "播放",
      icon: loadIcon(playing ? "thumb-pause.png" : "thumb-play.png"),
      click: () => onCommand("toggle")
    },
    { tooltip: "下一首", icon: loadIcon("thumb-next.png"), click: () => onCommand("next") }
  ]);
}
