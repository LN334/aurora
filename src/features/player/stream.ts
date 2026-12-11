import type { ProviderResult } from "../../bridge/env";
import { SOURCE_LABEL, type SourceId, type Track } from "../library/model";
import { candidatesOf } from "../library/candidates";

/**
 * 取流：本地下载 → 按平台优先级逐家问地址。
 *
 * 每次问地址都有超时，整首还有总预算。上游接口挂掉时它不会报错，只是一直不回，
 * 那种等待没有尽头——不能让一首歌吊死在一个卡住的接口上。
 */
export const STREAM_TIMEOUT_MS = 8000;
export const STREAM_BUDGET_MS = 20000;

/** provider stream 返回给这里的最小形状。 */
export type StreamWire = { url: string; level?: string };

export interface StreamFailure {
  provider: SourceId;
  message: string;
}

export interface StreamResult {
  url: string | null;
  level: string | null;
  provider: SourceId | null;
  failures: StreamFailure[];
  /** 取流途中被切歌打断，结果已作废。 */
  stale: boolean;
}

function nameOf(provider: string): string {
  return SOURCE_LABEL[provider as SourceId] ?? provider;
}

/**
 * 给一次 IPC 调用套超时。
 *
 * 主进程那边的请求还在跑，没法真的掐断，但这里不再等它：
 * 超时按一次失败计数，接着问下一家。
 */
function withTimeout<T>(call: Promise<ProviderResult<T>>, ms: number): Promise<ProviderResult<T>> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(
      () => resolve({ ok: false, code: "timeout", message: "响应超时" }),
      ms,
    );
    const settle = (r: ProviderResult<T>) => {
      window.clearTimeout(timer);
      resolve(r);
    };
    call.then(settle, () => settle({ ok: false, code: "ipc", message: "取流失败" }));
  });
}

export interface ResolveOptions {
  /** 单家等待上限，默认 STREAM_TIMEOUT_MS。 */
  timeoutMs?: number;
  /** 整首总预算，默认 STREAM_BUDGET_MS。 */
  budgetMs?: number;
  /** 取流途中被切歌就返回 stale，调用方自己决定丢弃。 */
  isStale?: () => boolean;
}

export async function resolveStream(track: Track, opts: ResolveOptions = {}): Promise<StreamResult> {
  const empty: StreamResult = { url: null, level: null, provider: null, failures: [], stale: false };
  const api = window.aurora?.provider;
  if (!api || !track.id) return empty;

  const candidates = candidatesOf(track);
  if (candidates.length === 0) return empty;

  const stale = () => opts.isStale?.() === true;

  /* 下载过的先读本地文件：断网也能放，且不必再向平台要地址。 */
  const local = await window.aurora?.download?.local(track.id).catch(() => null);
  if (local) return { url: local, level: "本地", provider: "local", failures: [], stale: false };
  if (stale()) return { ...empty, stale: true };

  const timeout = opts.timeoutMs ?? STREAM_TIMEOUT_MS;
  const budget = opts.budgetMs ?? STREAM_BUDGET_MS;
  const startedAt = performance.now();
  const failures: StreamFailure[] = [];

  for (const c of candidates) {
    const used = performance.now() - startedAt;
    if (used >= budget) break;
    const slice = Math.min(timeout, budget - used);

    const res = await withTimeout<StreamWire>(
      api.call<StreamWire>(c.provider, "stream", [
        c.nativeId,
        { title: track.title, artist: track.artist },
      ]),
      slice,
    );
    if (stale()) return { ...empty, failures, stale: true };

    if (res.ok && res.data?.url) {
      return {
        url: res.data.url,
        level: res.data.level ?? null,
        provider: c.provider as SourceId,
        failures,
        stale: false,
      };
    }
    if (!res.ok) {
      failures.push({
        provider: c.provider as SourceId,
        message: res.code === "timeout" ? nameOf(c.provider) + "响应超时" : res.message,
      });
    }
  }

  return { url: null, level: null, provider: null, failures, stale: false };
}
