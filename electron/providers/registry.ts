import { loadSettings } from "../settings";
import { logLine } from "../app-log";
import { readLyricCache, writeLyricCache } from "../lyrics-cache";
import type { Capability, Lyrics, Provider, ProviderId, Result } from "./types";

/**
 * 注册表：渲染层只跟这里说话。
 *
 * 一条通道装下所有平台的所有能力 —— `call(provider, method, args)`。旧仓
 * 的最初版本是「每能力一条 ipcMain.handle」，五家乘二十个能力就是上百条
 * 通道名，每加一家要改三处名字，而且「这家没这个能力」表达不出来（渲染层
 * 拿到的是 Electron 那句 'No handler registered'，跟业务无关）。
 */
const providers = new Map<ProviderId, Provider>();

export function registerProvider(provider: Provider): void {
  providers.set(provider.id, provider);
}

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  accent: string;
  capabilities: Capability[];
  /** 用户有没有在首启/设置里启用它。没启用既不搜也不取流（本机不受限）。 */
  enabled: boolean;
}

export function providerInfos(): ProviderInfo[] {
  const enabled = loadSettings().enabledProviders;
  return Array.from(providers.values()).map((p) => ({
    id: p.id,
    label: p.label,
    accent: p.accent,
    capabilities: [...p.capabilities],
    enabled: p.id === "local" || enabled.includes(p.id),
  }));
}

export function hasCapability(id: ProviderId, capability: Capability): boolean {
  return providers.get(id)?.capabilities.includes(capability) ?? false;
}

type AnyMethod = (...args: unknown[]) => unknown;

export async function callProvider(
  id: ProviderId,
  method: string,
  args: unknown[] = [],
): Promise<Result<unknown>> {
  const provider = providers.get(id);
  if (!provider) {
    return { ok: false, code: "unknown-provider", message: "没有接入 " + id };
  }
  /* 没启用的平台一律当「不存在」：搜索、榜单、目录、取流都走这条通道，
     在这里拦一次胜过在每个页面各写一遍。本机是本地文件，不算平台。 */
  if (id !== "local" && !loadSettings().enabledProviders.includes(id)) {
    return {
      ok: false,
      code: "disabled",
      message: provider.label + "未启用",
    };
  }
  const fn = (provider as unknown as Record<string, unknown>)[method];
  if (typeof fn !== "function") {
    return {
      ok: false,
      code: "unsupported",
      message: provider.label + " 不支持 " + method,
    };
  }
  const startedAt = Date.now();
  const invoke = () => (fn as AnyMethod).apply(provider, args);

  /* 歌词单独一条路：先看落盘缓存，未命中再问上游，失败原地重试一次。
     歌词在页面重开、切歌回来时会被反复要，上游偶发 reset 时重问一次的
     成本远低于让用户看到一次空歌词。 */
  if (method === "lyrics") {
    const nativeId = typeof args[0] === "string" ? args[0] : "";
    if (nativeId) {
      const cached = readLyricCache(id, nativeId);
      if (cached) return { ok: true, data: cached };
    }
    try {
      let data: unknown;
      try {
        data = await invoke();
      } catch {
        data = await invoke();
      }
      if (nativeId && data) writeLyricCache(id, nativeId, data as Lyrics);
      const elapsed = Date.now() - startedAt;
      if (elapsed > 3000) logLine("provider", id + ".lyrics 慢 " + elapsed + "ms");
      return { ok: true, data };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logLine("provider", id + ".lyrics 失败 " + (Date.now() - startedAt) + "ms: " + message);
      return { ok: false, code: "failed", message };
    }
  }

  try {
    const data = await invoke();
    const elapsed = Date.now() - startedAt;
    /* 只记慢的：正常调用每秒几十次，全记会把日志冲成一片噪音 */
    if (elapsed > 3000) logLine("provider", id + "." + method + " 慢 " + elapsed + "ms");
    return { ok: true, data };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logLine("provider", id + "." + method + " 失败 " + (Date.now() - startedAt) + "ms: " + message);
    return { ok: false, code: "failed", message };
  }
}
