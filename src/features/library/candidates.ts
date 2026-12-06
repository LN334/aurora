import { useSettings } from "../settings/store";
import type { Track } from "./model";

/** 一次取流/写收藏要试的来源：主来源与合并进来的各平台原始 id。 */
export type Candidate = { provider: string; nativeId: string };

function splitId(id: string): [string, string] | null {
  const i = id.indexOf(":");
  if (i <= 0) return null;
  return [id.slice(0, i), id.slice(i + 1)];
}

/**
 * 候选来源按设置里的平台优先级排序。
 *
 * 合并后的曲目带着各家的 nativeId（`alts`），没有 alts 时从 "provider:nativeId"
 * 的 id 拆出来——本机曲目的 nativeId 是绝对路径，含冒号，所以只切第一个。
 */
export function candidatesOf(track: Track): Candidate[] {
  const alts = (track.alts ?? []).filter((a) => a.nativeId);
  if (alts.length === 0) {
    const parts = splitId(track.id);
    return parts ? [{ provider: parts[0], nativeId: parts[1] }] : [];
  }
  const order = useSettings.getState().value.providerOrder ?? [];
  const rank = (p: string) => {
    const i = order.indexOf(p);
    return i < 0 ? order.length + 1 : i;
  };
  return [...alts].sort((x, y) => rank(x.provider) - rank(y.provider));
}
