import { app } from "electron";
import fs from "node:fs";
import path from "node:path";
import type { NeteaseQuality } from "./netease/types";
import { isQualityKey, QUALITY_TIERS } from "./quality";

/**
 * 主进程设置。
 *
 * 旧仓的 settings.ts 有 478 行，管着托盘、缩放、缓存、桌面歌词、更新间隔……
 * 这一版只保留音源接进来就要用的字段，其余随功能接回来再加，不做占位。
 *
 * 存储是一个 JSON 文件，同步读写：文件只有几 KB，异步省不到什么，反过来
 * 让「刚保存就读取」这种调用在多处拿到旧值。
 */
export interface AppSettings {
  /** 全局兜底档位。取流实际用 qualityByProvider，这里只给没单独设过的平台用。 */
  quality: NeteaseQuality;
  /** 按平台保存的档位，键是 provider id：母带只有网易云有，不会被套到别家。 */
  qualityByProvider: Record<string, string>;
  /** 音量 0~1。 */
  volume: number;
  /** 关掉再打开时接着上次的位置放。 */
  rememberPosition: boolean;
  /** 切歌时淡入淡出。 */
  crossfade: boolean;
  /** 音源优先级，越靠前越先试。 */
  providerOrder: string[];
  /** 关掉转场与旋转这类装饰性动效。 */
  reduceMotion: boolean;
  /** 用户主动启用的平台；没启用的既不搜也不取流。首次启动只有本机。 */
  enabledProviders: string[];
  /** 是否走完首次的「选平台」引导。 */
  onboarded: boolean;
  /** 均衡器开关。关掉时声音走原样，曲线留着下次开。 */
  eqEnabled: boolean;
  /** 10 段增益（dB），与渲染层的 EQ_BANDS 一一对应。 */
  eqGains: number[];
  /** 最近一次使用的预设名，只用来在面板里高亮。 */
  eqPreset: string;
  /** 关闭主窗时收进系统托盘，而不是退出。 */
  closeToTray: boolean;
  /** 播放时阻止系统因闲置挂起；息屏与屏幕保护照旧按电源计划走。 */
  preventSleepWhilePlaying: boolean;
  /** 界面缩放档，值取 ZOOM_LEVELS 里的一个。 */
  zoomFactor: number;
  /** 已经用系统气泡提示过「窗口仍在托盘里」。 */
  trayHintShown: boolean;
  /** 已播过的在线音频落盘复用的上限，单位 MB；0 表示关掉。 */
  mediaCacheLimitMb: number;
  /** 桌面歌词锁定时整窗穿透；状态存这里，重启不必再点一次。 */
  lyricLocked: boolean;
  /** 桌面歌词字号，只取 SIZES 里的几档。 */
  lyricSize: number;
  /** 桌面歌词是否显示译文。 */
  lyricTranslation: boolean;
  /** 全局歌词偏移，单位秒；正数让歌词提前出现。 */
  lyricOffsetSec: number;
  /** 新开始播放时的倍速；播放条上临时改的不存。 */
  defaultRate: number;
  /** 顶栏是否常显。默认收起，鼠标碰窗口顶部才滑下来。 */
  alwaysShowTopbar: boolean;
  /** 一首歌都没在放时把播放条收起来，只剩底部一条细线。 */
  autoHidePlaybar: boolean;
}

/** 认识的平台 id，渲染层送来的其余值一律丢掉。 */
const PROVIDER_IDS: readonly string[] = ["netease", "qq", "kugou", "qishui", "bilibili", "local"];

const DEFAULTS: AppSettings = {
  quality: "exhigh",
  qualityByProvider: {},
  volume: 0.8,
  rememberPosition: true,
  crossfade: false,
  providerOrder: ["netease", "qq", "kugou", "qishui", "bilibili", "local"],
  reduceMotion: false,
  /* 一开始什么都不推流，让用户第一次启动自己挑。本机是本地文件、不算平台，不在这张表里。 */
  enabledProviders: [],
  onboarded: false,
  /* 默认开着：它的开关只放在设置里，播放界面上不再出现。 */
  eqEnabled: true,
  eqGains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  eqPreset: "平直",
  closeToTray: true,
  preventSleepWhilePlaying: true,
  zoomFactor: 1,
  trayHintShown: false,
  mediaCacheLimitMb: 8192,
  lyricLocked: true,
  lyricSize: 28,
  lyricTranslation: true,
  lyricOffsetSec: 0,
  defaultRate: 1,
  alwaysShowTopbar: true,
  autoHidePlaybar: true,
};

/** 桌面歌词字号档，与 src/views/LyricWin.tsx 的 SIZES 一致。 */
export const LYRIC_SIZES: readonly number[] = [20, 24, 28, 32, 36];

/** 界面缩放档。比这更小的排版会挤字，更大的整页要横向滚。 */
export const ZOOM_LEVELS: readonly number[] = [0.8, 0.9, 1, 1.1, 1.2, 1.3];

/** 可保存的默认倍速，与 src/features/player/engine.ts 的 RATES 一致。 */
const RATES: readonly number[] = [0.75, 1, 1.25, 1.5, 2];

const QUALITIES: readonly string[] = [
  "standard",
  "higher",
  "exhigh",
  "lossless",
  "hires",
  "jyeffect",
  "sky",
  "jymaster",
];

/** 渲染层送来的东西一律不可信：认识的字段才收，值不在范围里就保住旧值。 */
function sanitize(patch: Partial<AppSettings>, base: AppSettings): AppSettings {
  const next: AppSettings = { ...base };
  if (typeof patch.quality === "string" && QUALITIES.includes(patch.quality)) {
    next.quality = patch.quality as NeteaseQuality;
  }
  if (patch.qualityByProvider && typeof patch.qualityByProvider === "object") {
    const merged: Record<string, string> = { ...next.qualityByProvider };
    for (const id of Object.keys(QUALITY_TIERS)) {
      const value = (patch.qualityByProvider as Record<string, unknown>)[id];
      if (isQualityKey(id, value)) merged[id] = value;
    }
    next.qualityByProvider = merged;
  }
  if (typeof patch.volume === "number" && Number.isFinite(patch.volume)) {
    next.volume = Math.min(1, Math.max(0, patch.volume));
  }
  if (typeof patch.rememberPosition === "boolean") next.rememberPosition = patch.rememberPosition;
  if (typeof patch.crossfade === "boolean") next.crossfade = patch.crossfade;
  if (typeof patch.reduceMotion === "boolean") next.reduceMotion = patch.reduceMotion;
  if (Array.isArray(patch.enabledProviders)) {
    const list = patch.enabledProviders.filter(
      (v): v is string => typeof v === "string" && PROVIDER_IDS.includes(v),
    );
    next.enabledProviders = Array.from(new Set(list));
  }
  if (typeof patch.onboarded === "boolean") next.onboarded = patch.onboarded;
  if (typeof patch.eqEnabled === "boolean") next.eqEnabled = patch.eqEnabled;
  if (Array.isArray(patch.eqGains) && patch.eqGains.length === 10) {
    next.eqGains = patch.eqGains.map((value) => {
      if (typeof value !== "number" || !Number.isFinite(value)) return 0;
      return Math.min(12, Math.max(-12, Math.round(value * 10) / 10));
    });
  }
  if (typeof patch.eqPreset === "string") next.eqPreset = patch.eqPreset.slice(0, 24);
  if (typeof patch.closeToTray === "boolean") next.closeToTray = patch.closeToTray;
  if (typeof patch.preventSleepWhilePlaying === "boolean") {
    next.preventSleepWhilePlaying = patch.preventSleepWhilePlaying;
  }
  if (typeof patch.zoomFactor === "number" && ZOOM_LEVELS.includes(patch.zoomFactor)) {
    next.zoomFactor = patch.zoomFactor;
  }
  if (typeof patch.trayHintShown === "boolean") next.trayHintShown = patch.trayHintShown;
  if (typeof patch.mediaCacheLimitMb === "number" && Number.isFinite(patch.mediaCacheLimitMb)) {
    next.mediaCacheLimitMb = Math.min(65_536, Math.max(0, Math.round(patch.mediaCacheLimitMb)));
  }
  if (typeof patch.lyricLocked === "boolean") next.lyricLocked = patch.lyricLocked;
  if (typeof patch.lyricSize === "number" && LYRIC_SIZES.includes(patch.lyricSize)) {
    next.lyricSize = patch.lyricSize;
  }
  if (typeof patch.lyricTranslation === "boolean") next.lyricTranslation = patch.lyricTranslation;
  if (typeof patch.lyricOffsetSec === "number" && Number.isFinite(patch.lyricOffsetSec)) {
    next.lyricOffsetSec = Math.min(5, Math.max(-5, Math.round(patch.lyricOffsetSec * 10) / 10));
  }
  if (typeof patch.defaultRate === "number" && RATES.includes(patch.defaultRate)) {
    next.defaultRate = patch.defaultRate;
  }
  if (typeof patch.alwaysShowTopbar === "boolean") next.alwaysShowTopbar = patch.alwaysShowTopbar;
  if (typeof patch.autoHidePlaybar === "boolean") next.autoHidePlaybar = patch.autoHidePlaybar;
  if (Array.isArray(patch.providerOrder)) {
    const list = patch.providerOrder.filter((v): v is string => typeof v === "string");
    if (list.length > 0) next.providerOrder = list;
  }
  return next;
}

function settingsFile(): string {
  return path.join(app.getPath("userData"), "settings.json");
}

/**
 * 磁盘上的值一律当作不可信输入：读坏了就回默认值，不抛。
 * 返回 ok=false 表示这次没读成（被占用、权限、解析失败），调用方不要把它缓存成会话基线，
 * 否则一次瞬时失败会让整场会话用默认值覆盖用户真实设置。
 */
function readFromDisk(): { value: AppSettings; ok: boolean } {
  const file = settingsFile();
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
    /* 旧文件缺的字段不能覆盖默认值：undefined 会让调用方拿到未定义状态。 */
    const defined = Object.fromEntries(
      Object.entries(raw).filter(([, value]) => value !== undefined),
    ) as Partial<AppSettings>;
    const merged = { ...DEFAULTS, ...defined };
    /* 老版本的设置文件没有这张表，补成空对象，读取处就不必处理 undefined。 */
    if (!merged.qualityByProvider || typeof merged.qualityByProvider !== "object") {
      merged.qualityByProvider = {};
    }
    return { value: merged, ok: true };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    /* 文件不存在＝首次启动，默认值就是真值，可以缓存。 */
    if (code === "ENOENT") return { value: { ...DEFAULTS }, ok: true };
    console.error("[aurora] could not read settings", error);
    return { value: { ...DEFAULTS }, ok: false };
  }
}

let cache: AppSettings | null | undefined = null;

export function loadSettings(): AppSettings {
  if (cache) return cache;
  const { value, ok } = readFromDisk();
  if (ok) cache = value;
  return value;
}

export function saveSettings(patch: Partial<AppSettings>): AppSettings {
  cache = sanitize(patch, loadSettings());
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(cache, null, 2));
  } catch (error) {
    console.error("[aurora] could not write settings", error);
  }
  return cache;
}
