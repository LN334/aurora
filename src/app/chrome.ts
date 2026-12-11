import { create } from "zustand";

/**
 * 顶栏外壳与搜索浮层的瞬时状态。
 *
 * 「常显」是用户设置（alwaysShowTopbar），不放在这里；这里只管鼠标碰出来的那一次展开，
 * 以及搜索浮层的开关。两者分家，设置改了不用惊动已经开着的窗口。
 */
interface ChromeState {
  topbarRevealed: boolean;
  /** 搜索浮层是否开着。搜什么、搜到哪一步由 features/search/store 管。 */
  searchOpen: boolean;
  reveal: () => void;
  hide: () => void;
  openSearch: () => void;
  closeSearch: () => void;
  toggleSearch: () => void;
}

export const useChrome = create<ChromeState>((set, get) => ({
  topbarRevealed: false,
  searchOpen: false,
  // 幂等：pointermove 一秒几十次，状态没翻就别推新对象，省掉订阅者的空转渲染。
  reveal: () => {
    if (get().topbarRevealed) return;
    set({ topbarRevealed: true });
  },
  hide: () => {
    if (!get().topbarRevealed) return;
    set({ topbarRevealed: false });
  },
  openSearch: () => set({ searchOpen: true }),
  closeSearch: () => set({ searchOpen: false }),
  toggleSearch: () => set({ searchOpen: !get().searchOpen }),
}));
