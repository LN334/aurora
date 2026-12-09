import { app, BrowserWindow, ipcMain, net, session } from "electron";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { boot } from "./boot";

export type UpdateState =
  | { status: "idle" }
  | { status: "disabled"; reason: string }
  | { status: "checking" }
  | { status: "available"; version: string; notes: string | null; size: number }
  | { status: "latest"; version: string }
  | { status: "downloading"; percent: number; transferred: number; total: number; bps: number }
  | { status: "ready"; version: string }
  | { status: "error"; message: string };

/*
 * 更新源自己实现，不用 electron-updater 的 feed。
 *
 * 原因：这台机器上 github.com 直连是不通的（releases/latest/download 会一直
 * 挂到超时），而 api.github.com 通。electron-updater 的 generic/github 两种
 * provider 都绕不开 github.com——generic 拼的是 <url>/latest.yml，github
 * provider 拿的是资产的 browser_download_url，都在主站。所以检查与下载都
 * 改走 REST API：assets 接口带 Accept: application/octet-stream 会 302 到
 * release-assets.githubusercontent.com，这条路是通的。
 *
 * 校验没有放松：latest.yml 里的 sha512 拿来比，对不上就删包报错。
 */
const REPO = process.env.AURORA_UPDATE_REPO ?? "LN334/aurora";
const API_LATEST = "https://api.github.com/repos/" + REPO + "/releases/latest";
/** 指向一个放 latest.yml + 安装包的静态目录（自建镜像/内网测试用）。 */
const MIRROR = (process.env.AURORA_UPDATE_URL ?? "").replace(/\/+$/, "");
const START_DELAY_MS = Number(process.env.AURORA_UPDATE_DELAY_MS) || 20_000;
const REQ_TIMEOUT = 25_000;

let state: UpdateState = { status: "idle" };
let wired = false;

/** 待安装包的本地路径与版本。 */
let pending: { file: string; version: string } | null = null;
/** 最近一次检查拿到的下载线索。 */
let foundRef: Found | null = null;
/** 正在下载中最新的进度采样（算瞬时速度用）。 */
let sampleAt = 0;
let sampleBytes = 0;

function broadcast(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send("update:state", state);
  }
}

/* 调试用：把当前状态吐给截图/探针脚本。 */
export function currentUpdateState(): UpdateState {
  return state;
}

function set(next: UpdateState): void {
  state = next;
  broadcast();
}

function reasonOf(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/\s+/g, " ").slice(0, 160);
}

function cmp(a: string, b: string): number {
  const norm = (v: string) => v.replace(/^v/i, "").split(/[.+-]/).slice(0, 3).map((n) => Number(n) || 0);
  const [x, y] = [norm(a), norm(b)];
  for (let i = 0; i < 3; i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

const UA = { "User-Agent": "Aurora-Updater", "X-GitHub-Api-Version": "2022-11-28" };

/*
 * 更新走一个独立的直连会话，不跟系统代理。
 *
 * 本机的现实是：系统代理指向 127.0.0.1:7890，而那个端口对 github 是黑洞
 * （连上不返回，一路挂到超时），直连 api.github.com 反而 200。net.fetch 默认
 * 用 defaultSession，会老老实实走系统代理，于是检查更新永远停在「检查中」。
 * 又不能把整个应用改成直连——平台上那些 API 与音频流还得靠代理。
 * 所以单独开一个 partition，只让它直连。
 */
let direct: Electron.Session | null = null;

function updateSession(): Electron.Session {
  if (!direct) {
    direct = session.fromPartition("aurora-updater");
    void direct.setProxy({ mode: "direct" });
  }
  return direct;
}

/** 直连发请求；万一直连不通（有些网络反过来只放代理），再退回系统代理试一次。 */
async function request(url: string, init: RequestInit): Promise<Response> {
  try {
    return await updateSession().fetch(url, init);
  } catch (error) {
    boot("update: direct failed (" + reasonOf(error) + "), retry via system proxy");
    return await net.fetch(url, init);
  }
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await request(url, { headers: { ...UA, Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(REQ_TIMEOUT) });
  if (!res.ok) throw new Error("GitHub API " + res.status);
  return (await res.json()) as T;
}

async function fetchText(url: string): Promise<string> {
  const res = await request(url, { headers: UA, signal: AbortSignal.timeout(REQ_TIMEOUT) });
  if (!res.ok) throw new Error("HTTP " + res.status + " " + url);
  return await res.text();
}

type Asset = { id: number; name: string; size: number };
type Release = { tag_name: string; name: string | null; body: string | null; assets: Asset[] };

/** latest.yml 里够用的那几行；不引 yaml 依赖，格式由 electron-builder 写死。 */
type Manifest = { version: string; url: string; sha512: string; size: number };

function parseManifest(raw: string): Manifest {
  const version = /^version:\s*(\S+)/m.exec(raw)?.[1] ?? "";
  const url = /^\s*-\s*url:\s*(\S+)/m.exec(raw)?.[1] ?? "";
  const sha512 = /sha512:\s*(\S+)/m.exec(raw)?.[1] ?? "";
  const size = Number(/^\s*size:\s*(\d+)/m.exec(raw)?.[1] ?? 0);
  if (!version || !url || !sha512) throw new Error("latest.yml 字段不全");
  return { version, url, sha512, size };
}

function cacheDir(): string {
  const dir = join(app.getPath("temp"), "aurora-update");
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** 检查更新。返回可用版本与下载所需的一切。 */
type Found = { version: string; notes: string | null; manifest: Manifest; assetUrl: string | null };

async function lookup(): Promise<Found | null> {
  if (MIRROR) {
    const manifest = parseManifest(await fetchText(MIRROR + "/latest.yml"));
    if (cmp(manifest.version, app.getVersion()) <= 0) return null;
    // 自建镜像可以放一份 notes.txt 当发行说明，没有就算了。
    const notes = await fetchText(MIRROR + "/notes.txt").then(
      (text) => text.trim().slice(0, 600) || null,
      () => null,
    );
    return { version: manifest.version, notes, manifest, assetUrl: MIRROR + "/" + encodeURIComponent(manifest.url) };
  }

  const rel = await fetchJson<Release>(API_LATEST);
  if (!rel || !rel.tag_name) throw new Error("release 数据为空");
  if (cmp(rel.tag_name, app.getVersion()) <= 0) return null;

  const ymlAsset = rel.assets.find((a) => a.name === "latest.yml");
  if (!ymlAsset) throw new Error("该 release 缺 latest.yml");
  const manifest = parseManifest(
    await fetchText("https://api.github.com/repos/" + REPO + "/releases/assets/" + ymlAsset.id),
  );

  // 清单里声明的安装包名，去 assets 里找对应的 id；找到才能用 API 通道下载。
  const exe = rel.assets.find((a) => a.name === manifest.url) ?? rel.assets.find((a) => /\.exe$/i.test(a.name));
  if (!exe) throw new Error("该 release 缺 exe");
  return {
    version: manifest.version,
    notes: (rel.body ?? "").slice(0, 600) || null,
    manifest,
    assetUrl: "https://api.github.com/repos/" + REPO + "/releases/assets/" + exe.id,
  };
}

async function check(): Promise<UpdateState> {
  if (state.status === "disabled") return state;
  // 已下完的包不能被一次后台复查冲掉，否则用户点不到「重启并安装」。
  if (state.status === "checking" || state.status === "downloading" || state.status === "ready") return state;
  set({ status: "checking" });
  try {
    const found = await lookup();
    if (!found) {
      set({ status: "latest", version: app.getVersion() });
      boot("update: latest " + app.getVersion());
    } else {
      boot("update: available " + found.version);
      pending = null;
      foundRef = found;
      set({ status: "available", version: found.version, notes: found.notes, size: found.manifest.size });
    }
  } catch (error) {
    boot("update check failed: " + reasonOf(error));
    set({ status: "error", message: "检查更新失败：" + reasonOf(error) });
  }
  return state;
}

async function download(): Promise<UpdateState> {
  if (state.status !== "available" || !foundRef) return state;
  const found = foundRef;
  const dest = join(cacheDir(), found.manifest.url);
  let handle: { close: () => void } | null = null;
  try {
    // 大包不能套 REQ_TIMEOUT：AbortSignal.timeout 是整条请求的绝对时限，
    // 147MB 在慢网下必会被砍断。连接问题交给 Chromium 自己的网络栈。
    const res = await request(found.assetUrl ?? "", {
      headers: { ...UA, Accept: "application/octet-stream" },
    });
    if (!res.ok || !res.body) throw new Error("下载 HTTP " + res.status);

    const total = Number(res.headers.get("content-length") ?? found.manifest.size) || found.manifest.size;
    const hash = createHash("sha512");
    const out = createWriteStream(dest);
    handle = out;

    let got = 0;
    sampleAt = Date.now();
    sampleBytes = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      hash.update(value);
      got += value.byteLength;
      if (!out.write(value)) await new Promise<void>((r) => out.once("drain", () => r()));
      const now = Date.now();
      if (now - sampleAt >= 400) {
        const bps = Math.round(((got - sampleBytes) * 1000) / (now - sampleAt));
        sampleAt = now;
        sampleBytes = got;
        set({ status: "downloading", percent: total ? Math.min(100, (got / total) * 100) : 0, transferred: got, total, bps });
      }
    }
    await new Promise<void>((r) => out.end(() => r()));
    handle = null;

    const digest = hash.digest("base64");
    if (digest !== found.manifest.sha512.trim()) {
      rmSync(dest, { force: true });
      throw new Error("校验失败（sha512 不匹配）");
    }

    pending = { file: dest, version: found.version };
    boot("update: downloaded " + found.version + " " + statSync(dest).size + "B");
    set({ status: "ready", version: found.version });
  } catch (error) {
    try {
      handle?.close();
    } catch {
      /* 关不掉就算了，下面还会删 */
    }
    rmSync(dest, { force: true });
    boot("update download failed: " + reasonOf(error));
    set({ status: "error", message: "下载更新失败：" + reasonOf(error) });
  }
  return state;
}

async function install(): Promise<boolean> {
  if (state.status !== "ready" || !pending || !existsSync(pending.file)) return false;
  const file = pending.file;
  // electron-builder 的 NSIS 安装器收到 --updated 就静默覆盖并保留快捷方式。
  // spawn 的失败是异步的（ENOENT/EACCES 走 error 事件），必须等一次 spawn 事件
  // 才知道真起来了没有，否则界面上会出现「点了没反应」。
  // Windows 上「文件不是可执行」这类错是同步抛的（spawn UNKNOWN），
  // 异步的 ENOENT/EACCES 才走 error 事件，两条都要接住。
  let child: ReturnType<typeof spawn>;
  try {
    child = spawn(file, ["--updated"], { detached: true, stdio: "ignore" });
  } catch (error) {
    boot("update install failed: " + reasonOf(error));
    set({ status: "error", message: "无法运行安装包：" + reasonOf(error) });
    return false;
  }
  const failure = await new Promise<string | null>((resolve) => {
    child.once("spawn", () => resolve(null));
    child.once("error", (error) => resolve(reasonOf(error)));
  });
  if (failure) {
    boot("update install failed: " + failure);
    set({ status: "error", message: "无法运行安装包：" + failure });
    return false;
  }
  child.unref();
  setTimeout(() => app.quit(), 400);
  return true;
}

/** 启动后延迟检查一次：不跟开屏与首屏目录抢带宽。 */
export function initUpdater(): void {
  if (wired) return;
  wired = true;

  ipcMain.handle("update:get", () => state);
  ipcMain.handle("update:check", () => check());
  ipcMain.handle("update:download", () => download());
  ipcMain.handle("update:install", () => install());
  ipcMain.handle("app:version", () => app.getVersion());

  if (!app.isPackaged && process.env.AURORA_UPDATE_FORCE !== "1") {
    set({ status: "disabled", reason: "开发版不检查更新" });
    return;
  }

  // 上一轮留下的半截包没有用处，启动时清掉。
  try {
    rmSync(join(app.getPath("temp"), "aurora-update"), { recursive: true, force: true });
  } catch {
    /* 目录被占就算了，不影响检查 */
  }

  setTimeout(() => {
    void check();
  }, START_DELAY_MS);
  // 长期开着也得能发现新版本：六小时复查一次，正在下载或已就绪时 check 会直接返回。
  setInterval(
    () => {
      void check();
    },
    6 * 60 * 60 * 1000,
  ).unref();
}
