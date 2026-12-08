/**
 * 渲染层的档位表，与 electron/quality.ts 一一对应。
 *
 * 两边各留一份是刻意的：主进程要用它收敛脏值，渲染层要用它画菜单，
 * 走 IPC 取一次表反而多一条异步路径。改档位时两处一起改。
 */
export interface QualityTier {
  key: string;
  label: string;
  note: string;
}

export const QUALITY_TIERS: Record<string, QualityTier[]> = {
  netease: [
    { key: "standard", label: "标准", note: "128k" },
    { key: "higher", label: "较高", note: "192k" },
    { key: "exhigh", label: "极高", note: "320k" },
    { key: "lossless", label: "无损", note: "FLAC" },
    { key: "hires", label: "Hi-Res", note: "高清" },
    { key: "jyeffect", label: "环绕", note: "音效" },
    { key: "sky", label: "沉浸", note: "音效" },
    { key: "jymaster", label: "母带", note: "最高" },
  ],
  qq: [
    { key: "standard", label: "标准", note: "128k" },
    { key: "higher", label: "较高", note: "192k" },
    { key: "exhigh", label: "极高", note: "320k" },
    { key: "lossless", label: "无损", note: "FLAC" },
    { key: "hires", label: "Hi-Res", note: "24bit" },
    { key: "master", label: "母带", note: "24bit/192k" },
  ],
  kugou: [
    { key: "standard", label: "标准", note: "128k" },
    { key: "higher", label: "较高", note: "128k" },
    { key: "exhigh", label: "极高", note: "320k" },
    { key: "lossless", label: "无损", note: "FLAC" },
  ],
  qishui: [
    { key: "standard", label: "标准", note: "128k" },
    { key: "high", label: "高", note: "较高" },
    { key: "lossless", label: "无损", note: "FLAC" },
    { key: "hires", label: "Hi-Res", note: "高清" },
  ],
  bilibili: [
    { key: "standard", label: "标准", note: "64k" },
    { key: "higher", label: "较高", note: "132k" },
    { key: "exhigh", label: "极高", note: "192k" },
    { key: "lossless", label: "无损", note: "FLAC" },
    { key: "hires", label: "Hi-Res", note: "高清" },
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
