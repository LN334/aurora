/**
 * 渲染层的档位表，与 electron/quality.ts 一一对应。
 *
 * 两边各留一份是刻意的：主进程要用它收敛脏值，渲染层要用它画菜单，
 * 走 IPC 取一次表反而多一条异步路径。改档位时两处一起改。
 *
 * `requires` 决定档位对谁可见：未登录只给标准，登录后到极高，会员到无损与
 * Hi-Res，高级会员才出现母带。菜单与设置页都只画账号拿得到的档。
 */
export type QualityNeed = "none" | "vip" | "svip";

export interface QualityTier {
  key: string;
  label: string;
  note: string;
  requires: QualityNeed;
}

export const QUALITY_TIERS: Record<string, QualityTier[]> = {
  netease: [
    { key: "standard", label: "标准", note: "128k", requires: "none" },
    { key: "higher", label: "较高", note: "192k", requires: "none" },
    { key: "exhigh", label: "极高", note: "320k", requires: "none" },
    { key: "lossless", label: "无损", note: "FLAC", requires: "vip" },
    { key: "hires", label: "Hi-Res", note: "高清", requires: "vip" },
    { key: "jyeffect", label: "环绕", note: "音效", requires: "vip" },
    { key: "sky", label: "沉浸", note: "音效", requires: "vip" },
    { key: "jymaster", label: "母带", note: "最高", requires: "svip" },
  ],
  qq: [
    { key: "standard", label: "标准", note: "128k", requires: "none" },
    { key: "higher", label: "较高", note: "192k", requires: "none" },
    { key: "exhigh", label: "极高", note: "320k", requires: "none" },
    { key: "lossless", label: "无损", note: "FLAC", requires: "vip" },
    { key: "hires", label: "Hi-Res", note: "24bit", requires: "vip" },
    { key: "master", label: "母带", note: "24bit/192k", requires: "svip" },
  ],
  kugou: [
    { key: "standard", label: "标准", note: "128k", requires: "none" },
    { key: "higher", label: "较高", note: "128k", requires: "none" },
    { key: "exhigh", label: "极高", note: "320k", requires: "none" },
    { key: "lossless", label: "无损", note: "FLAC", requires: "vip" },
  ],
  qishui: [
    { key: "standard", label: "标准", note: "128k", requires: "none" },
    { key: "high", label: "高", note: "较高", requires: "none" },
    { key: "lossless", label: "无损", note: "FLAC", requires: "vip" },
    { key: "hires", label: "Hi-Res", note: "高清", requires: "vip" },
  ],
  bilibili: [
    { key: "standard", label: "标准", note: "64k", requires: "none" },
    { key: "higher", label: "较高", note: "132k", requires: "none" },
    { key: "exhigh", label: "极高", note: "192k", requires: "none" },
    { key: "lossless", label: "无损", note: "FLAC", requires: "vip" },
    { key: "hires", label: "Hi-Res", note: "高清", requires: "vip" },
  ],
  local: [],
};

export const QUALITY_DEFAULT: Record<string, string> = {
  netease: "exhigh",
  qq: "exhigh",
  kugou: "exhigh",
  qishui: "high",
  bilibili: "exhigh",
  local: "standard",
};

export function tiersOf(provider: string | null | undefined): QualityTier[] {
  return (provider && QUALITY_TIERS[provider]) || [];
}

const NEED_RANK: Record<QualityNeed, number> = { none: 0, vip: 1, svip: 2 };

/** 账号能到第几级权限：基础档不设门槛，会员状态不明时按非会员处理。 */
function capacityRank(account: { loggedIn: boolean; vipTier: number | null } | null | undefined): number {
  if (!account?.loggedIn) return 0;
  if (account.vipTier === null) return 0;
  if (account.vipTier >= 2) return 2;
  if (account.vipTier >= 1) return 1;
  return 0;
}

/** 这个账号当前能选哪几档；拿不到的档不进菜单。 */
export function usableTiers(
  provider: string | null | undefined,
  account: { loggedIn: boolean; vipTier: number | null } | null | undefined,
): QualityTier[] {
  const rank = capacityRank(account);
  return tiersOf(provider).filter((tier) => NEED_RANK[tier.requires] <= rank);
}

/**
 * 上游档位键 → 界面文案。表里没有的原样显示。
 *
 * 播放条与正在播放页共用这一份：以前两处各抄一张表，加了新档位只改一处，
 * 另一处就原样印英文键。
 *
 * `缓存` 不是上游的键——各家 provider 命中本机缓存时用它说明「这段是从盘上读的」，
 * 不翻译的话播放条会直接印出「缓存」两个字。
 */
export const QUALITY_LABEL: Record<string, string> = {
  standard: "标准",
  higher: "较高",
  exhigh: "极高",
  lossless: "无损",
  hires: "Hi-Res",
  jyeffect: "环绕",
  sky: "沉浸",
  jymaster: "母带",
  master: "母带",
  high: "高",
  缓存: "本地缓存",
};

export function qualityLabel(level: string | null | undefined): string {
  if (!level) return "";
  return QUALITY_LABEL[level] ?? level;
}

/** 播的是本机文件（下载过或命中了缓存）：不参与换档，换档等于绕过缓存重取。 */
export function isLocalQuality(level: string | null | undefined): boolean {
  return level === "本地" || level === "缓存";
}

/** 这家这一轮该高亮哪一档：自己的选择 → 全局默认 → 该平台默认档。 */
export function targetOf(
  byProvider: Record<string, string> | undefined,
  fallback: string,
  provider: string | null | undefined,
): string {
  const tiers = tiersOf(provider);
  if (!provider || tiers.length === 0) return fallback;
  const own = byProvider?.[provider];
  if (own && tiers.some((tier) => tier.key === own)) return own;
  if (tiers.some((tier) => tier.key === fallback)) return fallback;
  return QUALITY_DEFAULT[provider] ?? fallback;
}
