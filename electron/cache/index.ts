import { app } from "electron";
import path from "node:path";
import { createMediaCache, type MediaCache } from "./media-cache";
import { loadSettings } from "../settings";

/**
 * 主进程唯一的音频缓存。
 *
 * 放在 userData/media-cache，与封面缓存并列，卸载应用即可清干净。只留一个实例：
 * 协议处理器与设置页必须看到同一份文件列表与同一个上限，否则「清除缓存」报出的
 * 体积和播放器实际命中的文件会对不上。
 */
let instance: MediaCache | null = null;

export function mediaCacheDir(): string {
  return path.join(app.getPath("userData"), "media-cache");
}

export function mediaCache(): MediaCache {
  if (!instance) {
    instance = createMediaCache(mediaCacheDir(), loadSettings().mediaCacheLimitMb);
  }
  return instance;
}

/** 缓存文件不在曲库里，但媒体协议要放行这一个目录。 */
export function isCachePath(file: string): boolean {
  const root = path.normalize(mediaCacheDir()) + path.sep;
  return path.normalize(file).startsWith(root);
}
