import { protocol } from "electron";
import path from "node:path";
import { libraryPaths } from "../local/store";
import { isCoverPath } from "../local/covers";
import { isCachePath } from "../cache";
import { isDownloadPath } from "../downloads";
import { serveFile } from "../wallpaper/protocol";

export const MEDIA_SCHEME = "aurora-media";

/** 白名单按库的内容变，改库后要失效一次。 */
let cache: Set<string> | null = null;

export function invalidateMediaCache(): void {
  cache = null;
}

function allowed(): Set<string> {
  if (!cache) cache = libraryPaths();
  return cache;
}

/** 路径编码放 pathname（hostname 会被小写化，base64url 撑不住）。 */
export function mediaUrlFor(file: string): string {
  const id = Buffer.from(file, "utf8").toString("base64url");
  return MEDIA_SCHEME + "://media/" + id;
}

export function decodeMediaId(id: string): string {
  return Buffer.from(id, "base64url").toString("utf8");
}

export function serveMediaProtocol(): void {
  protocol.handle(MEDIA_SCHEME, (request) => {
    const url = new URL(request.url);
    const id = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    let file = "";
    try {
      file = decodeMediaId(id);
    } catch {
      return new Response("bad id", { status: 400 });
    }
    if (!file) return new Response("bad id", { status: 400 });
    /* 本机封面落在自己的缓存目录，不算曲库文件，但同样只放行这一个目录。 */
    if (!isCoverPath(file) && !isCachePath(file) && !isDownloadPath(file) && !allowed().has(path.normalize(file))) {
      return new Response("not in library", { status: 403 });
    }
    return serveFile(file, request).catch(() => new Response("read failed", { status: 500 }));
  });
}
