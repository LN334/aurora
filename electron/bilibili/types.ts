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
