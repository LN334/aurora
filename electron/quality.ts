/**
 * 各平台可选、以及实际要用的音质档位。
 *
 * 档位不是全平台通用的：环绕与沉浸只有网易云有；QQ 到母带，酷狗目前到无损；
 * 汽水用自己的名字；B 站按视频音轨分档。所以选择按平台保存，
 * 取流时问「这家要哪一档」，而不是拿一个全局值去套四家。
 *
 * 每档还带一个 `requires`：能不能选由账号权限决定（未登录 / 登录 / 会员 /
 * 高级会员）。界面只列出账号拿得到的档，避免「选了高档、播放时静默降级」。
 */
export type QualityNeed = "none" | "vip" | "svip";

export interface QualityTier {
  key: string;
  label: string;
  requires: QualityNeed;
}

export const QUALITY_TIERS: Record<string, QualityTier[]> = {
  netease: [
    { key: "standard", label: "标准", requires: "none" },
    { key: "higher", label: "较高", requires: "none" },
    { key: "exhigh", label: "极高", requires: "none" },
    { key: "lossless", label: "无损", requires: "vip" },
    { key: "hires", label: "Hi-Res", requires: "vip" },
    { key: "jyeffect", label: "环绕", requires: "vip" },
    { key: "sky", label: "沉浸", requires: "vip" },
    { key: "jymaster", label: "母带", requires: "svip" },
  ],
  qq: [
    { key: "standard", label: "标准", requires: "none" },
    { key: "higher", label: "较高", requires: "none" },
    { key: "exhigh", label: "极高", requires: "none" },
    { key: "lossless", label: "无损", requires: "vip" },
    { key: "hires", label: "Hi-Res", requires: "vip" },
    { key: "master", label: "母带", requires: "svip" },
  ],
  kugou: [
    { key: "standard", label: "标准", requires: "none" },
    { key: "higher", label: "较高", requires: "none" },
    { key: "exhigh", label: "极高", requires: "none" },
    { key: "lossless", label: "无损", requires: "vip" },
  ],
  qishui: [
    { key: "standard", label: "标准", requires: "none" },
    { key: "high", label: "高", requires: "none" },
    { key: "lossless", label: "无损", requires: "vip" },
    { key: "hires", label: "Hi-Res", requires: "vip" },
  ],
  bilibili: [
    { key: "standard", label: "标准", requires: "none" },
    { key: "higher", label: "较高", requires: "none" },
    { key: "exhigh", label: "极高", requires: "none" },
    { key: "lossless", label: "无损", requires: "vip" },
    { key: "hires", label: "Hi-Res", requires: "vip" },
  ],
  local: [],
};

/** 没单独设过时，这家默认要哪一档。 */
export const QUALITY_DEFAULT: Record<string, string> = {
  netease: "exhigh",
  qq: "exhigh",
  kugou: "exhigh",
  qishui: "high",
  bilibili: "exhigh",
  local: "standard",
};

/** 账号这一侧的信息：登录没有、会员到第几级。 */
export interface QualityCapacity {
  loggedIn: boolean;
  /** 0 非会员，1 会员，2 高级会员；上游答不清时为 null。 */
  vipTier: number | null;
}

const NEED_RANK: Record<QualityNeed, number> = { none: 0, vip: 1, svip: 2 };

/**
 * 账号能到第几级权限：0 只有基础档，1 会员，2 高级会员。
 *
 * 只拿会员档做门槛。标准/较高/极高不标权限——未登录也能请求，平台给多少
 * 是平台的事，我们不再主动往下压一档。会员状态不明（null）时按 0 处理：
 * 宁可先不列无损，也不要在播放时才发现拿不到再降下来。
 */
function capacityRank(capacity: QualityCapacity): number {
  if (!capacity.loggedIn) return 0;
  if (capacity.vipTier === null) return 0;
  if (capacity.vipTier >= 2) return 2;
  if (capacity.vipTier >= 1) return 1;
  return 0;
}

/** 这个账号当前能选哪几档。 */
export function usableTiers(provider: string, capacity: QualityCapacity): QualityTier[] {
  const rank = capacityRank(capacity);
  return (QUALITY_TIERS[provider] ?? []).filter((tier) => NEED_RANK[tier.requires] <= rank);
}

export function tierKeys(provider: string): string[] {
  return (QUALITY_TIERS[provider] ?? []).map((tier) => tier.key);
}

export function isQualityKey(provider: string, key: unknown): key is string {
  return typeof key === "string" && tierKeys(provider).includes(key);
}

export function fallbackQuality(provider: string): string {
  return QUALITY_DEFAULT[provider] ?? "exhigh";
}

/**
 * 解析某平台这一轮实际要的档位：该平台自己的选择 → 全局默认 → 该平台默认档。
 * 全局默认是旧版留下的单个值，只当兜底，不再代表所有平台。
 */
export function qualityForFrom(
  settings: { quality: string; qualityByProvider?: Record<string, string> },
  provider: string,
): string {
  const own = settings.qualityByProvider?.[provider];
  if (isQualityKey(provider, own)) return own;
  if (isQualityKey(provider, settings.quality)) return settings.quality;
  return fallbackQuality(provider);
}
