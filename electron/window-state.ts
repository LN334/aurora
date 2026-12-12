/** 窗口尺寸与位置的记忆：用户把窗口拖到顺手的地方、调成顺眼的大小，重启不该回到默认那一版。 */
import fs from "node:fs";
import path from "node:path";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WindowState {
  width: number;
  height: number;
  /** 坐标只在还能落在某块屏上时才用；否则窗口跑去看不见的地方，等于打不开。 */
  x?: number;
  y?: number;
  maximized: boolean;
}

export const DEFAULT_WINDOW_STATE: WindowState = { width: 1280, height: 800, maximized: false };
export const MIN_WINDOW_WIDTH = 960;
export const MIN_WINDOW_HEIGHT = 620;
/** 至少要露出这么一块，才算「用户还看得见这个窗口」。 */
const VISIBLE_WIDTH = 160;
const VISIBLE_HEIGHT = 80;

const FILE_NAME = "window-state.json";

function finite(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function clampAxis(value: number, min: number): number {
  return Math.max(min, Math.min(16384, Math.round(value)));
}

/**
 * 拔掉副屏、换了分辨率之后，上次的坐标可能落在屏幕外。
 * 这种情况只留尺寸、丢掉坐标——窗口按系统默认位置出现，至少还看得见。
 */
export function clampWindowState(raw: unknown, workAreas: Rect[]): WindowState {
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const width = clampAxis(finite(data.width) ?? DEFAULT_WINDOW_STATE.width, MIN_WINDOW_WIDTH);
  const height = clampAxis(finite(data.height) ?? DEFAULT_WINDOW_STATE.height, MIN_WINDOW_HEIGHT);
  const maximized = data.maximized === true;
  const x = finite(data.x);
  const y = finite(data.y);
  if (x === null || y === null) return { width, height, maximized };
  const visible = workAreas.some((area) => {
    const overlapWidth = Math.min(x + width, area.x + area.width) - Math.max(x, area.x);
    const overlapHeight = Math.min(y + height, area.y + area.height) - Math.max(y, area.y);
    return overlapWidth >= VISIBLE_WIDTH && overlapHeight >= VISIBLE_HEIGHT;
  });
  return visible ? { width, height, x: Math.round(x), y: Math.round(y), maximized } : { width, height, maximized };
}

/** 读上次的窗口。文件坏了、没写过、坐标全在屏幕外，都退回默认，绝不让启动失败。 */
export function loadWindowState(dir: string, workAreas: Rect[]): WindowState {
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(path.join(dir, FILE_NAME), "utf-8"));
    return clampWindowState(raw, workAreas);
  } catch {
    return { ...DEFAULT_WINDOW_STATE };
  }
}

/** 写窗口状态。记不住就记不住，别让关窗跟着失败。 */
export function saveWindowState(dir: string, state: WindowState): void {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, FILE_NAME), JSON.stringify(state), "utf-8");
  } catch {
    /* ignore */
  }
}
