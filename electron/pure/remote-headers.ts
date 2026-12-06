/**
 * 在线音频代理要补的上游请求头。
 *
 * 绝大多数上游什么都不用带：代理存在的意义是给页面一个同源的字节流。但 B 站
 * 的音视频地址绑了 UA 与 Referer，缺任一个都回 403（实测只带 UA 也是 403），
 * 所以按域名与签名参数认出它。
 *
 * 抽成纯模块是为了能直接单测：protocol.ts 必须 import electron，测不了。
 */

/** B 站认的浏览器 UA。Electron 默认 UA 带 Electron 字样，会被判为非浏览器。 */
export const BILIBILI_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const BILIBILI_REFERER = "https://www.bilibili.com/";

/** 见过的 CDN 后缀。CDN 域名会换，所以参数判定是兜底。 */
const BILIBILI_HOSTS = [
  "bilivideo.com",
  "bilivideo.cn",
  "hdslb.com",
  "bilibili.com",
  "mountaintoys.cn",
  "szbdyd.com",
];

export function upstreamHeaders(target: URL): Record<string, string> {
  const host = target.hostname.toLowerCase();
  const byHost = BILIBILI_HOSTS.some((suffix) => host === suffix || host.endsWith("." + suffix));
  /* B 站音视频地址一定带 upsig 或 uparams；域名表漏了新 CDN 时靠它认出来。 */
  const bySignature = target.searchParams.has("upsig") || target.searchParams.has("uparams");
  if (byHost || bySignature) {
    return { "user-agent": BILIBILI_UA, referer: BILIBILI_REFERER };
  }
  return {};
}
