import { create } from "zustand";

/**
 * 顶栏外壳的瞬时状态。
 *
 * 「常显」是用户设置（alwaysShowTopbar），不放在这里；这里只管鼠标碰出来的那一次展开，
 * 以及「去搜一下」这种一次性请求。两者分开，设置改了不用惊动已经开着的窗口。
 */
interface ChromeState {
  topbarRevealed: boolean;
  /** 每次要求聚焦搜索就 +1；顶栏拿它当令牌，值变了才去 focus。 */
  searchSeq: number;
  reveal: () => void;
  hide: () => void;
  requestSearchFocus: () => void;
}

export const useChrome = create<ChromeState>((set) => ({
  topbarRevealed: false,
  searchSeq: 0,
  reveal: () => set({ topbarRevealed: true }),
  hide: () => set({ topbarRevealed: false }),
  requestSearchFocus: () => set((s) => ({ topbarRevealed: true, searchSeq: s.searchSeq + 1 })),
}));