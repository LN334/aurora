/**
 * 各平台可选、以及实际要用的音质档位。
 *
 * 档位不是全平台通用的：环绕与沉浸只有网易云有；QQ 到母带，酷狗目前到无损；
 * 汽水用自己的名字；B 站按视频音轨分档。所以选择按平台保存，
 * 取流时问「这家要哪一档」，而不是拿一个全局值去套四家。
 */
export interface QualityTier {
  key: string;
  label: string;
}

export const QUALITY_TIERS: Record<string, QualityTier[]> = {
  netease: [
    { key: "standard", label: "标准" },
    { key: "higher", label: "较高" },
    { key: "exhigh", label: "极高" },
    { key: "lossless", label: "无损" },
    { key: "hires", label: "Hi-Res" },
    { key: "jyeffect", label: "环绕" },
    { key: "sky", label: "沉浸" },
    { key: "jymaster", label: "母带" },
  ],
  qq: [
    { key: "standard", label: "标准" },
    { key: "higher", label: "较高" },
    { key: "exhigh", label: "极高" },
    { key: "lossless", label: "无损" },
    { key: "hires", label: "Hi-Res" },
    { key: "master", label: "母带" },
  ],
  kugou: [
    { key: "standard", label: "标准" },
    { key: "higher", label: "较高" },
    { key: "exhigh", label: "极高" },
    { key: "lossless", label: "无损" },
  ],
  qishui: [
    { key: "standard", label: "标准" },
    { key: "high", label: "高" },
    { key: "lossless", label: "无损" },
    { key: "hires", label: "Hi-Res" },
  ],
  bilibili: [
    { key: "standard", label: "标准" },
    { key: "higher", label: "较高" },
    { key: "exhigh", label: "极高" },
    { key: "lossless", label: "无损" },
    { key: "hires", label: "Hi-Res" },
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
