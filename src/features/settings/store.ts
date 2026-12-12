import { create } from "zustand";
import type { AppSettings } from "../../bridge/env";

const FALLBACK: AppSettings = {
  quality: "exhigh",
  qualityByProvider: {},
  volume: 0.8,
  rememberPosition: true,
  crossfade: false,
  providerOrder: ["netease", "qq", "kugou", "qishui", "bilibili", "local"],
  reduceMotion: false,
  enabledProviders: [],
  onboarded: false,
  /* 均衡器默认开着：开关只在设置里，界面里不再摆一个。 */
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

type SettingsStore = {
  ready: boolean;
  value: AppSettings;
  init: () => Promise<void>;
  patch: (patch: Partial<AppSettings>) => Promise<void>;
};

/**
 * 设置读在主进程、写也回主进程。渲染层只留一份镜像，
 * 免得两个窗口各存一份以后对不上。
 */
export const useSettings = create<SettingsStore>((set) => ({
  ready: false,
  value: FALLBACK,

  init: async () => {
    const api = window.aurora?.settings;
    if (!api) return;
    const value = await api.get();
    set({ value, ready: true });
  },

  patch: async (patch) => {
    const api = window.aurora?.settings;
    if (!api) return;
    const value = await api.patch(patch);
    set({ value });
  },
}));
