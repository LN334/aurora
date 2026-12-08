import type { SourceId, Track } from "./model";
import { candidatesOf } from "./candidates";

/** 写收藏的结果：只描述发生了什么，提示由调用方决定怎么说。 */
export type LikeResult =
  | { ok: true; provider: SourceId }
  | { ok: false; message: string }
  | { ok: false; skipped: true };

interface ProviderInfo {
  id: string;
  enabled: boolean;
  capabilities: string[];
}

/**
 * 把喜欢写到平台。
 *
 * 候选顺序沿用取流那套（设置里的平台优先级）：听的是哪家的流，就先写哪家；
 * 那家写不了（未登录、没有 like 能力）再退到下一条候选。本机曲目没有可写的
 * 平台，返回 skipped，界面不为此弹提示。
 */
export async function syncLike(track: Track, liked: boolean): Promise<LikeResult> {
  const api = window.aurora?.provider;
  if (!api) return { ok: false, skipped: true };

  const candidates = candidatesOf(track);
  if (candidates.length === 0) return { ok: false, skipped: true };

  let caps: ProviderInfo[] = [];
  try {
    caps = await api.caps();
  } catch {
    return { ok: false, message: "无法读取平台能力" };
  }

  const writable = caps.filter((c) => c.enabled && c.capabilities.includes("like"));
  const usable = candidates.filter((c) => writable.some((w) => w.id === c.provider));
  if (usable.length === 0) return { ok: false, skipped: true };

  let lastMessage = "";
  let needsLogin = 0;
  for (const candidate of usable) {
    const res = await api.call<boolean>(candidate.provider, "like", [candidate.nativeId, liked]);
    // 只要调用没抛错就算写成功：各家的返回体不统一（有的回 true，有的回写入条数）
    if (res.ok) return { ok: true, provider: candidate.provider as SourceId };
    lastMessage = res.message;
    if (res.message.includes("登录")) needsLogin += 1;
  }

  if (needsLogin === usable.length) {
    return { ok: false, message: "登录后可收藏到平台" };
  }
  return { ok: false, message: lastMessage || (liked ? "收藏失败" : "取消收藏失败") };
}
