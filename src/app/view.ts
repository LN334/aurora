import { create } from "zustand";
import type { Track } from "../features/library/model";

export type View =
  | "home"
  | "rank"
  | "search"
  | "now"
  | "liked"
  | "recent"
  | "playlists"
  | "albums"
  | "artists"
  | "collected"
  | "local"
  | "account"
  | "settings";

export type SettingsSection = "appearance" | "playback" | "sources" | "hotkeys" | "about";

export type DetailKind = "album" | "artist" | "playlist" | "track";

export interface DetailRef {
  kind: DetailKind;
  /** 完整 id，形如 "netease:404764114"；缺失时详情页按 name 去搜 */
  id?: string;
  /** 名字兜底：没有 id 也能打开一个页面（搜得到就填，搜不到就空态） */
  name?: string;
  /** 提示用：列表里点歌手名时知道往哪家找 */
  provider?: string;
  /** 单曲详情直接带上整条记录，省掉一次「按名字重搜」 */
  track?: Track;
}

/** 一次可回退的位置。顶栏的 ‹ › 就在这些快照之间走。 */
type Snapshot = { view: View; section: SettingsSection; detail: DetailRef | null };

interface ViewState {
  view: View;
  section: SettingsSection;
  /** 非空时盖在 view 之上，当作详情页 */
  detail: DetailRef | null;
  past: Snapshot[];
  future: Snapshot[];
  setView: (v: View) => void;
  setSection: (s: SettingsSection) => void;
  openDetail: (d: DetailRef) => void;
  closeDetail: () => void;
  back: () => void;
  forward: () => void;
}

const same = (a: Snapshot, b: Snapshot) =>
  a.view === b.view && a.section === b.section && a.detail?.id === b.detail?.id && a.detail?.kind === b.detail?.kind;

const HISTORY_MAX = 60;

/**
 * 任何一次界面跳转都先记一份当前状态。
 * 这样顶栏的 ‹ › 与详情页的「返回」是同一套历史，不会互相打脸。
 */
export const useView = create<ViewState>((set, get) => {
  const push = (next: Partial<ViewState>) => {
    const s = get();
    const now: Snapshot = { view: s.view, section: s.section, detail: s.detail };
    const target = { view: next.view ?? s.view, section: next.section ?? s.section, detail: next.detail ?? null };
    if (same(now, target as Snapshot)) return {};
    return { ...next, past: [...s.past, now].slice(-HISTORY_MAX), future: [] };
  };

  return {
    view: "home",
    section: "appearance",
    detail: null,
    past: [],
    future: [],

    setView: (view) => set(push({ view, detail: null })),
    setSection: (section) => set(push({ section, view: "settings", detail: null })),
    openDetail: (detail) => set(push({ detail })),
    closeDetail: () => set(push({ detail: null })),

    back: () =>
      set((s) => {
        const prev = s.past[s.past.length - 1];
        if (!prev) return {};
        const now: Snapshot = { view: s.view, section: s.section, detail: s.detail };
        return {
          view: prev.view,
          section: prev.section,
          detail: prev.detail,
          past: s.past.slice(0, -1),
          future: [now, ...s.future].slice(0, HISTORY_MAX),
        };
      }),

    forward: () =>
      set((s) => {
        const next = s.future[0];
        if (!next) return {};
        const now: Snapshot = { view: s.view, section: s.section, detail: s.detail };
        return {
          view: next.view,
          section: next.section,
          detail: next.detail,
          past: [...s.past, now].slice(-HISTORY_MAX),
          future: s.future.slice(1),
        };
      }),
  };
});
