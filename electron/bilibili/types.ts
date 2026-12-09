/**
 * B 站这条通道的形状。
 *
 * 与其它平台一样声明两遍：这里给主进程编译，`src/features/library/model.ts`
 * 里的镜像给渲染层编译，两边靠约定同步。
 */

/** 共享档位里 B 站用得上的五个：它的音频轨就是这五级。 */
export type BilibiliQuality = "standard" | "higher" | "exhigh" | "lossless" | "hires";

export interface BilibiliVideo {
  /** 数字 id，作为共享层的 nativeId。 */
  aid: number;
  /** 字符串 id，取播放地址时用。 */
  bvid: string;
  title: string;
  author: string;
  cover: string | null;
  /** 秒。 */
  duration: number;
  /** playurl 要的分段 id；搜索阶段是 0，取流时现查。 */
  cid: number;
}

export type BilibiliStreamResult =
  | {
      ok: true;
      stream: { url: string; br: number; level: BilibiliQuality; duration: number; trial: boolean };
    }
  | { ok: false; reason: string; message?: string };

/** B 站的账号资料（`/x/web-interface/nav` 能答的那些）。 */
export interface BilibiliAccount {
  loggedIn: boolean;
  /** 数字 uid，收藏夹按它查。 */
  mid: number;
  nickname: string;
  avatar: string | null;
  /** 大会员是否有效。 */
  vip: boolean;
  /** 0 不是，1 是（B 站只有一档，界面不必画"高级"）。 */
  vipTier: number;
  level: number;
}

/** 一个收藏夹，当「歌单」用。 */
export interface BilibiliFavorite {
  id: number;
  name: string;
  count: number;
  cover: string | null;
}

/** 收藏夹里的一条：视频条目，取流还是按 aid。 */
export interface BilibiliFavoriteItem {
  aid: number;
  bvid: string;
  title: string;
  upper: string;
  cover: string | null;
  /** 秒。 */
  duration: number;
}

/** 扫码轮询：成功时把 cookie 一起带出来。 */
export type BilibiliQrPoll =
  | { status: "waiting" | "scanned" | "expired" | "failed"; message?: string }
  | { status: "confirmed"; cookie: string };

