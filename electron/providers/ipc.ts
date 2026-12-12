import { ipcMain } from "electron";
import { callProvider, providerInfos } from "./index";
import { probeStream } from "../remote/probe";
import type { ProviderId } from "./types";

/**
 * 两条通道：能力表 + 调用。
 *
 * 渲染层拿到 provider 名或其原始 id 都行 —— adapter 里做一次 String()，
 * 但这里拒掉任何不在表里的名字，免得把陌生字符串转发进某家的 URL 拼接。
 */
const KNOWN: ReadonlySet<string> = new Set(["netease", "qq", "kugou", "qishui", "bilibili", "local"]);

interface CallRequest {
  provider: string;
  method: string;
  args?: unknown[];
}

export function initProviderIpc(): void {
  ipcMain.handle("provider:caps", () => providerInfos());

  ipcMain.handle("provider:call", async (_event, request: CallRequest) => {
    if (!request || typeof request !== "object") {
      return { ok: false, code: "bad-request", message: "缺少调用参数" };
    }
    if (!KNOWN.has(request.provider)) {
      return { ok: false, code: "unknown-provider", message: "未接入 " + request.provider };
    }
    if (typeof request.method !== "string" || !/^[a-zA-Z][a-zA-Z0-9]{0,40}$/.test(request.method)) {
      return { ok: false, code: "bad-method", message: "方法名不合法" };
    }
    return callProvider(request.provider as ProviderId, request.method, request.args ?? []);
  });

  /*
   * 取流前的探针。放在主进程是因为页面 fetch 不到上游（没 CORS 头），
   * 而这里还能顺手补上 B 站那种必需的 UA/Referer。
   */
  ipcMain.handle("provider:probe", (_event, url: unknown) => {
    if (typeof url !== "string" || !/^https?:\/\//i.test(url)) {
      return { resolved: false, status: 0, bytes: 0, contentType: "", fake: false, reason: "地址不合法" };
    }
    return probeStream(url);
  });
}
