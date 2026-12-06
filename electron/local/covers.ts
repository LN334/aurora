import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import { mediaUrlFor } from "../media/protocol";

/** 嵌入封面抽出来落到这里，媒体协议只放行这一个目录。 */
export function coversDir(): string {
  return path.join(app.getPath("userData"), "localCovers");
}

/**
 * 把嵌入封面写成一个缓存文件，返回能直接给 img 的地址。
 *
 * 文件名取「路径 + 修改时间 + 字节数」的摘要：同一首换了封面会得到新名字，
 * 不用管失效；重复扫同一首则命中缓存，不会反复写盘。
 */
export function writeCover(file: string, picture: { data: Uint8Array }): string | null {
  try {
    const st = fs.statSync(file);
    const hash = crypto
      .createHash("sha1")
      .update(file + "|" + st.mtimeMs + "|" + picture.data.byteLength)
      .digest("hex")
      .slice(0, 20);
    const dir = coversDir();
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const out = path.join(dir, hash + ".img");
    if (!fs.existsSync(out)) fs.writeFileSync(out, picture.data);
    return mediaUrlFor(out);
  } catch {
    return null;
  }
}

export function isCoverPath(file: string): boolean {
  const dir = coversDir();
  return path.normalize(path.dirname(file)) === path.normalize(dir);
}
