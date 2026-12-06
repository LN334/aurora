import { net, protocol } from "electron";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";
import { pathFor } from "./registry";

export const WALLPAPER_SCHEME = "aurora-wallpaper";

const MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".m4v": "video/mp4",
  ".mp3": "audio/mpeg",
  ".flac": "audio/flac",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".wma": "audio/x-ms-wma",
  ".aiff": "audio/aiff",
  ".ape": "audio/x-ape",
};

/** 渲染层要 fetch 这些协议的字节（场景壁纸的 scene.pkg），跨源得给 CORS。 */
const CORS = { "access-control-allow-origin": "*" };

function mimeOf(file: string): string {
  return MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream";
}

/** 支持 Range 的本地文件响应，壁纸协议与 aurora-media 共用。 */
export async function serveFile(file: string, request: Request): Promise<Response> {
  const stat = await fs.promises.stat(file);
  const total = stat.size;
  const type = mimeOf(file);
  const range = request.headers.get("range");

  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (m) {
      let start = m[1] ? Number(m[1]) : 0;
      let end = m[2] ? Number(m[2]) : total - 1;
      if (!m[1] && m[2]) {
        start = Math.max(0, total - Number(m[2]));
        end = total - 1;
      }
      end = Math.min(end, total - 1);
      if (start > end) {
        return new Response(null, {
          status: 416,
          headers: { ...CORS, "content-range": "bytes */" + total },
        });
      }
      const stream = fs.createReadStream(file, { start, end });
      return new Response(Readable.toWeb(stream) as ReadableStream, {
        status: 206,
        headers: {
          ...CORS,
          "content-type": type,
          "content-range": "bytes " + start + "-" + end + "/" + total,
          "accept-ranges": "bytes",
          "content-length": String(end - start + 1),
        },
      });
    }
  }

  if (!total) {
    return net.fetch(pathToFileURL(file).toString());
  }

  const stream = fs.createReadStream(file);
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    status: 200,
    headers: {
      ...CORS,
      "content-type": type,
      "content-length": String(total),
      "accept-ranges": "bytes",
    },
  });
}

/**
 * 只服务登记表里出现过的文件：渲染层拿到的是 id，拿不到路径，
 * 也无法构造别的 id 去读盘。
 */
export function serveWallpaperProtocol() {
  protocol.handle(WALLPAPER_SCHEME, (request) => {
    const url = new URL(request.url);
    // aurora-wallpaper://<id>：id 落在 host 上，不是 path。
    const id =
      url.hostname || decodeURIComponent(url.pathname.replace(/^\/+/, "").split("/")[0] || "");
    const file = pathFor(id);
    if (!file) return new Response("not found", { status: 404 });
    return serveFile(file, request).catch(() => new Response("read failed", { status: 500 }));
  });
}
