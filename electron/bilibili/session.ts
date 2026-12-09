import { app, safeStorage } from "electron";
import fs from "node:fs";
import path from "node:path";

/**
 * B 站的登录态：一条 cookie，按档案加密落盘。
 *
 * `SESSDATA` 就是整份账号会话（配合 `bili_jct` 才能写操作，`DedeUserID`
 * 用来认人），拿到它的人能冒充用户，所以和网易云那条走同一套处理：Electron
 * 的 `safeStorage`（Windows 上是 DPAPI），不写明文，读不回来就当没登录。
 *
 * 键同样是档案 id：一个档案一份身份，切档案不该看到上一个的收藏夹。
 * 拿不到钥匙串时只存内存，本次会话有效，重启即登出——宁可让用户重扫一次，
 * 也不把凭证明文落盘。
 */

const memory = new Map<string, string>();

let warned = false;

function safeProfileId(profileId: string): string {
  const trimmed = String(profileId ?? "").trim();
  return /^[A-Za-z0-9_-]{1,64}$/.test(trimmed) ? trimmed : "default";
}

const sessionFile = (profileId: string): string =>
  path.join(app.getPath("userData"), "bilibili-session." + safeProfileId(profileId) + ".bin");

export function readSession(profileId: string): string {
  const key = safeProfileId(profileId);
  const cached = memory.get(key);
  if (cached) return cached;
  try {
    if (!safeStorage.isEncryptionAvailable()) return "";
    const value = safeStorage.decryptString(fs.readFileSync(sessionFile(key)));
    memory.set(key, value);
    return value;
  } catch {
    /* 首次运行、换了系统钥匙、文件被截断：都按「未登录」处理。 */
    return "";
  }
}

export function writeSession(profileId: string, cookie: string): void {
  if (!cookie) return;
  const key = safeProfileId(profileId);
  memory.set(key, cookie);
  try {
    if (!safeStorage.isEncryptionAvailable()) {
      if (!warned) {
        warned = true;
        console.error("[aurora] no OS keyring; bilibili sessions will not survive a restart");
      }
      return;
    }
    fs.mkdirSync(path.dirname(sessionFile(key)), { recursive: true });
    fs.writeFileSync(sessionFile(key), safeStorage.encryptString(cookie));
  } catch (error) {
    console.error("[aurora] could not persist the bilibili session", error);
  }
}

export function hasSession(profileId: string): boolean {
  return readSession(profileId).length > 0;
}

export function clearSession(profileId: string): void {
  const key = safeProfileId(profileId);
  memory.delete(key);
  try {
    fs.rmSync(sessionFile(key), { force: true });
  } catch {
    /* 本来就没有是常态。 */
  }
}
