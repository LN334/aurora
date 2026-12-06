import { app, protocol } from "electron";
import fs from "node:fs";
import path from "node:path";

/** 生产渲染层由 aurora-app://app/ 提供；与旧版保持同一套私有协议。 */
const SCHEME = "aurora-app";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};

export function registerAppProtocol() {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
    },
    {
      scheme: "aurora-media",
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
    },
    {
      scheme: "aurora-wallpaper",
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
    },
    {
      scheme: "aurora-remote",
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
    },
  ]);
}

export function serveAppProtocol() {
  const root = path.join(app.getAppPath(), "dist");
  protocol.handle(SCHEME, (request) => {
    const url = new URL(request.url);
    const rel = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    const target = path.normalize(path.join(root, rel || "index.html"));
    if (!target.startsWith(root)) {
      return new Response("forbidden", { status: 403 });
    }
    /*
     * 必须用 fs 读，不能交给 net.fetch(file://)。
     *
     * 打包后 dist 在 app.asar 里，Chromium 的网络栈打不开归档内的路径：
     * 请求会一直挂着、窗口永远停在 loading。Electron 给 fs 打了 asar 补丁，
     * 所以这里读字节再自己拼 Response。
     */
    try {
      const data = fs.readFileSync(target);
      return new Response(new Uint8Array(data), {
        headers: { "content-type": MIME[path.extname(target).toLowerCase()] ?? "application/octet-stream" },
      });
    } catch {
      return new Response("not found", { status: 404 });
    }
  });
}
