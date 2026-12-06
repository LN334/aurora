import { net, protocol } from "electron";
import { isIP } from "node:net";
import { upstreamHeaders } from "../pure/remote-headers";

/**
 * 在线音源的本地代理。
 *
 * 为什么要代理：播放要经过 Web Audio 做均衡，而页面读不了一个跨域源——
 * `<audio>` 加了 crossOrigin 后，上游不返回 CORS 头就是纯静音（不是报错）。
 * 代理把上游字节以本应用自己的源重新送出，顺带透传 Range，拖动才正常。
 *
 * 地址里放的是被 base64url 编码的原始 URL，页面无法借此访问内网（见 blocked）。
 */
export const REMOTE_SCHEME = "aurora-remote";

const CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "accept-ranges": "bytes",
  "access-control-expose-headers": "content-range, content-length, accept-ranges",
};

const PASSTHROUGH = ["content-type", "content-length", "content-range", "etag", "last-modified"];

function decodeId(id: string): string {
  const base64 = id.replace(/-/g, "+").replace(/_/g, "/");
  const text = Buffer.from(base64, "base64").toString("utf8");
  /* 页面侧为了 btoa 能处理非 ASCII，先 encodeURIComponent 了一遍。 */
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** 自用代理不该能打到本机服务与内网设备上。域名不解析，只挡字面地址与常见本地名。 */
function blocked(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return true;
  const version = isIP(host);
  if (version === 4) {
    const [a, b] = host.split(".").map(Number);
    if (a === 0 || a === 127 || a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }
  if (version === 6) {
    if (host === "::" || host === "::1") return true;
    if (host.startsWith("fe80") || host.startsWith("fc") || host.startsWith("fd")) return true;
  }
  return false;
}

export function serveRemoteProtocol(): void {
  protocol.handle(REMOTE_SCHEME, async (request) => {
    const id = decodeURIComponent(new URL(request.url).pathname.replace(/^\/+/, ""));
    if (!id) return new Response("bad request", { status: 400, headers: CORS });

    let target: URL;
    try {
      target = new URL(decodeId(id));
    } catch {
      return new Response("bad request", { status: 400, headers: CORS });
    }
    if (target.protocol !== "https:" && target.protocol !== "http:") {
      return new Response("forbidden", { status: 403, headers: CORS });
    }
    if (blocked(target.hostname)) return new Response("forbidden", { status: 403, headers: CORS });

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          ...CORS,
          "access-control-allow-methods": "GET, HEAD, OPTIONS",
          "access-control-allow-headers": "range",
          "access-control-max-age": "600",
        },
      });
    }

    const headers: Record<string, string> = upstreamHeaders(target);
    const range = request.headers.get("range");
    if (range) headers.range = range;

    try {
      const upstream = await net.fetch(target.toString(), {
        method: request.method === "HEAD" ? "HEAD" : "GET",
        headers,
      });
      const out = new Headers(CORS);
      for (const key of PASSTHROUGH) {
        const value = upstream.headers.get(key);
        if (value) out.set(key, value);
      }
      return new Response(upstream.body, { status: upstream.status, headers: out });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return new Response(message, { status: 502, headers: { ...CORS, "content-type": "text/plain; charset=utf-8" } });
    }
  });
}
