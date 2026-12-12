import type { ProbeInfo, ProviderResult } from "../../bridge/env";
import { SOURCE_LABEL, type SourceId, type Track } from "../library/model";
import { candidatesOf } from "../library/candidates";
import { createWarmCache } from "./warm";

/**
 * 取流：本地下载 → 按平台优先级逐家问地址。
 *
 * 每次问地址都有超时，整首还有总预算。上游接口挂掉时它不会报错，只是一直不回，
 * 那种等待没有尽头——不能让一首歌吊死在一个卡住的接口上。
 */
export const STREAM_TIMEOUT_MS = 8000;
export const STREAM_BUDGET_MS = 20000;
/** 单次探针上限。它只拉 16KB，慢到这个数就说明上游不给字节。 */
export const PROBE_TIMEOUT_MS = 4000;

/** provider stream 返回给这里的最小形状。 */
export type StreamWire = { url: string; level?: string; trial?: boolean; bitrate?: number };

export interface StreamFailure {
  provider: SourceId;
  message: string;
}

export interface StreamResult {
  url: string | null;
  level: string | null;
  provider: SourceId | null;
  failures: StreamFailure[];
  /** 上游只给了试听片段（没买/没登录通常 30 秒就断）。 */
  trial: boolean;
  /** 取流途中被切歌打断，结果已作废。 */
  stale: boolean;
}

function nameOf(provider: string): string {
  return SOURCE_LABEL[provider as SourceId] ?? provider;
}

/**
 * 刚解析过、还没用掉的地址。
 *
 * 连播时预取的那首迟早要播：与其换曲后再走一遍「问地址 + 探针」（上游慢时两三秒），
 * 不如把它留在手边。地址带签名会过期，所以只认 20 秒内的。
 */
const warm = createWarmCache<StreamResult>(20_000);

/** 换档/手动换源后地址会变，别让旧档的地址被误用。 */
export function clearWarm(): void {
  warm.clear();
}

function remember(track: Track, result: StreamResult): StreamResult {
  if (result.url) warm.put(track.id, result);
  return result;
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

/**
 * 探针带自己的超时：主进程那边可能卡在 DNS 或慢 CDN 上，这里不再等。
 * 判不出真假就放行——宁可放一首可能坏的歌，也不平白多等四秒。
 */
async function probe(url: string, ms: number): Promise<ProbeInfo> {
  const api = window.aurora?.provider;
  if (!api?.probe) {
    return { resolved: false, status: 0, bytes: 0, contentType: "", fake: false, reason: "没有探针" };
  }
  const timeout: ProbeInfo = {
    resolved: false,
    status: 0,
    bytes: 0,
    contentType: "",
    fake: false,
    reason: "探针超时",
  };
  try {
    return await Promise.race([
      api.probe(url),
      new Promise<ProbeInfo>((resolve) => window.setTimeout(() => resolve(timeout), ms)),
    ]);
  } catch {
    return { ...timeout, reason: "探针失败" };
  }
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
  const empty: StreamResult = { url: null, level: null, provider: null, failures: [], trial: false, stale: false };
  const api = window.aurora?.provider;
  if (!api || !track.id) return empty;

  const candidates = candidatesOf(track);
  if (candidates.length === 0) return empty;

  const stale = () => opts.isStale?.() === true;

  /* 下载过的先读本地文件：断网也能放，且不必再向平台要地址。 */
  const local = await window.aurora?.download?.local(track.id).catch(() => null);
  if (local) return { url: local, level: "本地", provider: "local", failures: [], trial: false, stale: false };
  if (stale()) return { ...empty, stale: true };

  /* 预取过就直接用：省掉一轮 IPC + 探针，连播换曲几乎立刻出声。 */
  const warmed = warm.take(track.id);
  if (warmed) return warmed;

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
      /*
       * 地址到手不代表能放：上游有时回 200 + 一百字节空 m4a，或者一张防盗链错误页。
       * 先拉一小段验一下。探针自己超时/失败时不拦——那是探针的事，不是音源的事。
       */
      const left = Math.max(800, budget - (performance.now() - startedAt));
      const check = await probe(res.data.url, Math.min(PROBE_TIMEOUT_MS, left));
      if (stale()) return { ...empty, failures, stale: true };
      if (check.fake) {
        failures.push({
          provider: c.provider as SourceId,
          message: nameOf(c.provider) + "给的音源无效（" + check.reason + "）",
        });
        continue;
      }
      return remember(track, {
        url: res.data.url,
        level: res.data.level ?? null,
        provider: c.provider as SourceId,
        failures,
        trial: res.data.trial === true,
        stale: false,
      });
    }
    if (!res.ok) {
      failures.push({
        provider: c.provider as SourceId,
        message: res.code === "timeout" ? nameOf(c.provider) + "响应超时" : res.message,
      });
    }
  }

  return { url: null, level: null, provider: null, failures, trial: false, stale: false };
}
