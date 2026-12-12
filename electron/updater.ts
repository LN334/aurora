import { app, BrowserWindow, ipcMain, net, session, shell } from "electron";
import { createHash, type Hash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { boot } from "./boot";

export type UpdateState =
  | { status: "idle" }
  | { status: "disabled"; reason: string }
  | { status: "checking" }
  | { status: "available"; version: string; notes: string | null; size: number }
  | { status: "latest"; version: string }
  | { status: "downloading"; percent: number; transferred: number; total: number; bps: number; source: string }
  | { status: "ready"; version: string }
  /* 远端版本号比本机还低：项目重构后版本号回落到 0.1.0，只给下载入口，不自动装。 */
  | { status: "manual"; version: string; url: string }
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
/**
 * 项目重构后新仓库：0.16.1 之后的新版都发在那里。
 * 下载入口固定指过去，不跟更新检查的 REPO 走（0.16.1 自己还在旧仓库）。
 */
const NEXT_REPO = "LN334/aurora-next";
const API_LATEST = "https://api.github.com/repos/" + REPO + "/releases/latest";
/** 指向一个放 latest.yml + 安装包的静态目录（自建镜像/内网测试用）。 */
const MIRROR = (process.env.AURORA_UPDATE_URL ?? "").replace(/\/+$/, "");
/**
 * 下载加速前缀，逗号分隔，例如 https://ghproxy.example/ 。
 * 拼在 github 原始下载地址前面，只影响安装包，不影响检查。
 */
const PROXIES = (process.env.AURORA_UPDATE_PROXIES ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
/** 调试时可能想设 0；`Number(x) || 默认` 会把 0 当成没设，这里显式判空。 */
const START_DELAY_MS = process.env.AURORA_UPDATE_DELAY_MS === undefined || process.env.AURORA_UPDATE_DELAY_MS === ""
  ? 20_000
  : Math.max(0, Number(process.env.AURORA_UPDATE_DELAY_MS) || 0);
const REQ_TIMEOUT = 25_000;
/** 下载中这么久收不到一个字节就换源。大包不能设整条请求的绝对时限。 */
const STALL_MS = 30_000;
/** 换源探测的单源预算，探不通的那个不该拖着整体。 */
const PROBE_TIMEOUT = 8_000;

let state: UpdateState = { status: "idle" };
let wired = false;
/** --update-probe 跑的时候，把每一步都记下来一起吐盘，省得去翻 app 日志。 */
const probeLog: string[] = [];

function note(line: string): void {
  if (probeLog.length < 200) probeLog.push(line);
}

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

async function fetchText(url: string, headers: Record<string, string> = UA): Promise<string> {
  const res = await request(url, { headers, signal: AbortSignal.timeout(REQ_TIMEOUT) });
  if (!res.ok) throw new Error("HTTP " + res.status + " " + url);
  return await res.text();
}

type Asset = { id: number; name: string; size: number };
type Release = { tag_name: string; name: string | null; body: string | null; assets: Asset[]; html_url: string };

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

async function lookupMirror(): Promise<Found | null> {
  const manifest = parseManifest(await fetchText(MIRROR + "/latest.yml"));
  if (cmp(manifest.version, app.getVersion()) <= 0) return null;
  // 自建镜像可以放一份 notes.txt 当发行说明，没有就算了。
  const notes = await fetchText(MIRROR + "/notes.txt").then(
    (text) => text.trim().slice(0, 600) || null,
    () => null,
  );
  return {
    version: manifest.version,
    notes,
    manifest,
    tag: null,
    assetUrl: null,
    mirror: MIRROR + "/" + encodeURIComponent(manifest.url),
  };
}

async function lookupGithub(): Promise<Found | Manual | null> {
  const rel = await fetchJson<Release>(API_LATEST);
  if (!rel || !rel.tag_name) throw new Error("release 数据为空");
  const order = cmp(rel.tag_name, app.getVersion());
  /*
   * 远端比本机还低：项目重构后版本号重置成 0.1.0。这时候不能报「已是最新」——
   * 要让用户知道该去下新包，而不是干等自动更新（semver 不会往回走）。
   */
  if (order < 0) {
    return { kind: "manual", version: rel.tag_name.replace(/^v/i, ""), url: rel.html_url };
  }
  if (order === 0) return null;

  const ymlAsset = rel.assets.find((a) => a.name === "latest.yml");
  if (!ymlAsset) throw new Error("该 release 缺 latest.yml");
  /*
   * assets 端点回什么由 Accept 决定：默认给的是资产 JSON 元数据（名字、大小…），
   * 不是文件本身。不带 application/octet-stream 就会把 JSON 当 yml 解析，报「字段不全」。
   */
  const manifest = parseManifest(
    await fetchText("https://api.github.com/repos/" + REPO + "/releases/assets/" + ymlAsset.id, {
      ...UA,
      Accept: "application/octet-stream",
    }),
  );

  // 清单里声明的安装包名，去 assets 里找对应的 id；找到才能用 API 通道下载。
  const exe = rel.assets.find((a) => a.name === manifest.url) ?? rel.assets.find((a) => /\.exe$/i.test(a.name));
  if (!exe) throw new Error("该 release 缺 exe");
  return {
    version: manifest.version,
    notes: (rel.body ?? "").slice(0, 600) || null,
    manifest,
    tag: rel.tag_name,
    assetUrl: "https://api.github.com/repos/" + REPO + "/releases/assets/" + exe.id,
    mirror: null,
  };
}

/**
 * 检查更新。返回可用版本与下载所需的一切。
 *
 * 配了镜像就先走镜像，镜像挂了不再干等——回落到 GitHub 自己，两条路只要通一条
 * 就能查到新版本；两条都断才把错误抛给界面。
 */
type Found = {
  version: string;
  notes: string | null;
  manifest: Manifest;
  tag: string | null;
  assetUrl: string | null;
  mirror: string | null;
};

/** 版本号倒挂时的结果：只带下载页地址。 */
type Manual = { kind: "manual"; version: string; url: string };

async function lookup(): Promise<Found | Manual | null> {
  if (MIRROR) {
    try {
      return await lookupMirror();
    } catch (error) {
      boot("update: mirror failed (" + reasonOf(error) + "), fall back to github");
    }
  }
  return await lookupGithub();
}

/** 一个下载源。name 进日志，headers 是因为 API 资产通道要指定 Accept 才会 302。 */
type Source = { name: string; url: string; headers: Record<string, string> };

function sourcesOf(found: Found): Source[] {
  const out: Source[] = [];
  if (found.mirror) out.push({ name: "镜像", url: found.mirror, headers: {} });
  if (found.assetUrl) {
    out.push({
      name: "GitHub API",
      url: found.assetUrl,
      headers: { ...UA, Accept: "application/octet-stream" },
    });
  }
  if (found.tag) {
    const direct =
      "https://github.com/" + REPO + "/releases/download/" + encodeURIComponent(found.tag) + "/" + encodeURIComponent(found.manifest.url);
    out.push({ name: "GitHub 直连", url: direct, headers: {} });
    for (const prefix of PROXIES) {
      out.push({ name: "加速 " + prefix.replace(/^https?:\/\//, "").replace(/\/+$/, ""), url: prefix + direct, headers: {} });
    }
  }
  return out;
}

/**
 * 探一下这个源能不能拿字节。
 *
 * 只要一个字节：Range: bytes=0-0。能返回 206 或 200 都算通——有些 CDN 忽略
 * Range 直接吐整包，这里读完头就取消，不真收 body。
 */
async function probe(source: Source): Promise<number | null> {
  const began = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT);
  try {
    const res = await request(source.url, {
      headers: { ...source.headers, Range: "bytes=0-0" },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    await res.body?.cancel().catch(() => undefined);
    return Date.now() - began;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** 并发探所有源，可用的按快慢排；一个都不通就把原顺序原样交出去，让下载自己再试。 */
async function rank(sources: Source[]): Promise<Source[]> {
  const timed = await Promise.all(
    sources.map(async (source) => ({ source, ms: await probe(source) })),
  );
  const ok = timed.filter((t) => t.ms !== null).sort((a, b) => (a.ms ?? 0) - (b.ms ?? 0));
  if (ok.length === 0) {
    boot("update: no source answered the probe, try in order");
    return sources;
  }
  const summary = ok.map((t) => t.source.name + "=" + t.ms + "ms").join(", ");
  boot("update: sources " + summary);
  note("probe " + summary);
  return ok.map((t) => t.source);
}

/** 已有半截包的摘要；续传时得把它接着喂进 sha512，否则整包校验永远对不上。 */
async function hashOfFile(file: string, hash: Hash): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const input = createReadStream(file);
    input.on("data", (chunk) => hash.update(chunk));
    input.on("end", () => resolve());
    input.on("error", reject);
  });
}

/**
 * 从一个源把包拉全，写进 part。能续就续。
 *
 * 返回 true 表示包已经完整落到 part（还没校验）；抛错表示这个源没成，
 * part 会留着给下一个源接着下。
 */
async function pull(source: Source, part: string, total: number, onProgress: (got: number) => void): Promise<void> {
  const have = existsSync(part) ? statSync(part).size : 0;
  if (have > 0) {
    if (have >= total && total > 0) return;
    boot("update: resume " + have + "/" + total + " from " + source.name);
    note("resume " + have + "/" + total + " via " + source.name);
  }

  const controller = new AbortController();
  let stall = setTimeout(() => controller.abort(), STALL_MS);
  const headers: Record<string, string> = { ...source.headers };
  if (have > 0) headers.Range = "bytes=" + have + "-";

  let res: Response;
  try {
    res = await request(source.url, { headers, signal: controller.signal });
  } catch (error) {
    clearTimeout(stall);
    throw error;
  }

  let start = have;
  if (res.status === 416) {
    /* 服务器说这个范围越界：本地那段已经不比它小了，当成下完了交给校验。 */
    clearTimeout(stall);
    return;
  }
  if (!res.ok || !res.body) {
    clearTimeout(stall);
    throw new Error("HTTP " + res.status);
  }
  if (res.status !== 206) {
    /* 不理 Range 的源：只能从头来，本地那截作废。 */
    start = 0;
    rmSync(part, { force: true });
  }
  const length = Number(res.headers.get("content-length") ?? 0);
  onProgress(start);

  const out = start > 0 ? createWriteStream(part, { flags: "r+", start }) : createWriteStream(part);
  let got = start;
  try {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      clearTimeout(stall);
      stall = setTimeout(() => controller.abort(), STALL_MS);
      got += value.byteLength;
      if (!out.write(value)) await new Promise<void>((r) => out.once("drain", () => r()));
      onProgress(got);
    }
  } finally {
    clearTimeout(stall);
    await new Promise<void>((r) => out.end(() => r()));
  }

  const written = existsSync(part) ? statSync(part).size : 0;
  if (total > 0 && written < total) {
    throw new Error("只下到 " + written + " / " + total + " 字节");
  }
  if (total === 0 && length > 0 && got < length) {
    throw new Error("只下到 " + got + " / " + length + " 字节");
  }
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
    } else if ("kind" in found) {
      boot("update: manual " + found.version + " " + found.url);
      set({ status: "manual", version: found.version, url: found.url });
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
  const part = dest + ".part";
  const total = found.manifest.size;

  const sources = await rank(sourcesOf(found));
  if (sources.length === 0) {
    set({ status: "error", message: "没有可用的下载源" });
    return state;
  }

  sampleAt = Date.now();
  sampleBytes = existsSync(part) ? statSync(part).size : 0;
  let lastError = "没有可用的下载源";
  let current = sources[0];

  for (let i = 0; i < sources.length; i++) {
    const source = sources[i];
    current = source;
    try {
      await pull(source, part, total, (got) => {
        const now = Date.now();
        if (now - sampleAt < 400) return;
        const bps = Math.round(((got - sampleBytes) * 1000) / (now - sampleAt));
        sampleAt = now;
        sampleBytes = got;
        set({
          status: "downloading",
          percent: total ? Math.min(100, (got / total) * 100) : 0,
          transferred: got,
          total,
          bps,
          source: source.name,
        });
      });
    } catch (error) {
      lastError = source.name + "：" + reasonOf(error);
      boot("update: " + source.name + " failed (" + reasonOf(error) + ")");
      if (i < sources.length - 1) boot("update: switch to " + sources[i + 1].name);
      continue;
    }

    /* 拉完了：整包喂一遍 sha512，对得上才改名。 */
    const hash = createHash("sha512");
    await hashOfFile(part, hash);
    const digest = hash.digest("base64");
    if (digest !== found.manifest.sha512.trim()) {
      rmSync(part, { force: true });
      lastError = "校验失败（sha512 不匹配）";
      boot("update: checksum mismatch from " + source.name);
      continue;
    }

    renameSync(part, dest);
    pending = { file: dest, version: found.version };
    boot("update: downloaded " + found.version + " " + statSync(dest).size + "B via " + source.name);
    note("done " + statSync(dest).size + "B via " + source.name);
    set({ status: "ready", version: found.version });
    return state;
  }

  set({ status: "error", message: "下载更新失败：" + lastError + "（已试 " + current.name + "）" });
  boot("update download failed: " + lastError);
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

/** 新版都发在新仓库，界面上「下载新版」固定开这里。 */
const NEXT_RELEASES = "https://github.com/" + NEXT_REPO + "/releases";
const RELEASES_URL = "https://github.com/" + REPO + "/releases";

/**
 * 打开下载页。只放行这两处 releases 地址——入口是从渲染进程叫过来的，
 * 参数必须当成不可信输入。
 */
function openDownload(url: unknown): void {
  const target = typeof url === "string" && url ? url : NEXT_RELEASES;
  const ok =
    target === NEXT_RELEASES ||
    target.startsWith(NEXT_RELEASES + "/") ||
    target === RELEASES_URL ||
    target.startsWith(RELEASES_URL + "/");
  if (!ok) {
    boot("update open rejected: " + String(target).slice(0, 80));
    return;
  }
  void shell.openExternal(target);
}

/** 启动后延迟检查一次：不跟开屏与首屏目录抢带宽。 */
export function initUpdater(): void {
  if (wired) return;
  wired = true;

  ipcMain.handle("update:get", () => state);
  ipcMain.handle("update:check", () => check());
  ipcMain.handle("update:download", () => download());
  ipcMain.handle("update:install", () => install());
  ipcMain.handle("update:open-download", (_event, url: unknown) => openDownload(url));
  ipcMain.handle("app:version", () => app.getVersion());

  /*
   * --update-probe=<path>：一次性跑检查 + 下载，把状态与步骤吐盘再退出。
   * 只给测试脚本用，界面上没有入口。放在开发版判断之前，否则开发版永远走到 disabled。
   */
  const probeOut = process.argv.find((a) => a.startsWith("--update-probe="))?.slice("--update-probe=".length);
  if (probeOut) {
    void (async () => {
      try {
        await check();
        note("check -> " + state.status);
        if (state.status === "available") {
          note("sources " + sourcesOf(foundRef!).map((s) => s.name + " -> " + s.url).join(" | "));
        }
        if (state.status === "available" && !process.argv.includes("--update-no-download")) {
          await download();
          note("download -> " + state.status);
        }
      } catch (error) {
        note("probe error " + reasonOf(error));
      }
      try {
        writeFileSync(probeOut, JSON.stringify({ state, probeLog }, null, 2), "utf8");
      } catch {
        /* 写不出去也退，测试脚本那边会看到文件缺失 */
      }
      setTimeout(() => app.exit(0), 200);
    })();
    return;
  }

  if (!app.isPackaged && process.env.AURORA_UPDATE_FORCE !== "1") {
    set({ status: "disabled", reason: "开发版不检查更新" });
    return;
  }

  /*
   * 上一轮留下的半截包不清了：那是下次续传的起点。
   * 只有版本对不上（新包换了名字）才在下载前被自己覆盖。
   */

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
