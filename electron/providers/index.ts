import { registerProvider } from "./registry";
import { neteaseProvider } from "./netease";
import { qishuiProvider } from "./qishui";
import { kugouProvider } from "./kugou";
import { qqProvider } from "./qq";
import { bilibiliProvider } from "./bilibili";
import { localProvider } from "./local";

/**
 * 接入点。加一家 = 在这里 register 一行；渲染层不用改。
 */
registerProvider(neteaseProvider);
registerProvider(qishuiProvider);
registerProvider(qqProvider);
registerProvider(kugouProvider);
registerProvider(bilibiliProvider);
registerProvider(localProvider);

export { callProvider, hasCapability, providerInfos } from "./registry";
export type { ProviderInfo } from "./registry";
export type * from "./types";
