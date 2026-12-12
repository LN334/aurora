import { useEffect, useState } from "react";
import { useWallpaper } from "../features/wallpaper/store";
import { useSettings } from "../features/settings/store";
import { useView } from "../app/view";
import { useAccounts } from "../features/account/useAccounts";
import { useDownloads } from "../features/downloads/store";
import { SOURCE_LABEL, type SourceId } from "../features/library/model";
import { ProviderLogos } from "../ui/ProviderLogo";
import { QUALITY_DEFAULT, QUALITY_TIERS, usableTiers } from "../features/player/quality";
import type { UpdateState, WallpaperItem } from "../bridge/env";
import { Modal } from "../ui/Modal";
import { sizedCover } from "../ui/coverUrl";
import { LyricSettings, PlaybackExtras, StartSettings } from "./SettingsExtras";

function urlFor(id: string) {
  return window.aurora?.wallpaper.urlFor(id) ?? "";
}

/** 与主进程 electron/settings.ts 的 ZOOM_LEVELS 一致。 */
const ZOOM_LEVELS = [
  { value: 0.8, label: "80%" },
  { value: 0.9, label: "90%" },
  { value: 1, label: "100%" },
  { value: 1.1, label: "110%" },
  { value: 1.2, label: "120%" },
  { value: 1.3, label: "130%" },
];
const KIND_TAG: Record<string, string> = { scene: "场景", video: "视频", web: "网页" };

function WallpaperTile({ item, active, onClick }: { item: WallpaperItem; active: boolean; onClick: () => void }) {
  // 图片壁纸自身就是缩略图；其余类型用工程里的 preview
  const thumb = item.kind === "image" ? item.id : item.previewId;
  const tag = KIND_TAG[item.kind];
  return (
    <button className={"wp-tile" + (active ? " active" : "")} onClick={onClick} title={item.name}>
      {thumb ? (
        <img src={sizedCover(urlFor(thumb), 240) ?? urlFor(thumb)} alt="" loading="lazy" />
      ) : (
        <span className="wp-video-mark">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
            <path d="M8 5.5v13l11-6.5-11-6.5Z" />
          </svg>
        </span>
      )}
      {tag && <span className="wp-kind">{tag}</span>}
      <span className="wp-name">{item.name}</span>
    </button>
  );
}

function Appearance() {
  const { config, items, addDir, removeDir, setActive, setStyle, refresh } = useWallpaper();
  const reduceMotion = useSettings((s) => s.value.reduceMotion);
  const patch = useSettings((s) => s.patch);
  const motion = !reduceMotion;
  const alwaysShowTopbar = useSettings((s) => s.value.alwaysShowTopbar);
  const autoHidePlaybar = useSettings((s) => s.value.autoHidePlaybar);

  return (
    <>
      <h1 className="page-title">背景壁纸</h1>

      <section className="panel">
        <div className="panel-head">
          <div>
            <div className="panel-title">壁纸库</div>
          </div>
          <div className="panel-actions">
            <button className="btn ghost" onClick={() => void refresh()}>
              重新读取
            </button>
            <button className="btn" onClick={() => void addDir()}>
              添加文件夹
            </button>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="wp-empty">
            暂无壁纸。
          </div>
        ) : (
          <div className="wp-grid">
            <button
              className={"wp-tile none" + (config.activeId === null ? " active" : "")}
              onClick={() => void setActive(null)}
            >
              <span className="wp-none-mark">无</span>
              <span className="wp-name">不设壁纸</span>
            </button>
            {items.map((it) => (
              <WallpaperTile
                key={it.id}
                item={it}
                active={config.activeId === it.id}
                onClick={() => void setActive(it.id)}
              />
            ))}
          </div>
        )}

        {config.dirs.length > 0 && (
          <div className="wp-dirs">
            {config.dirs.map((dir) => (
              <div className="wp-dir" key={dir}>
                <span className="wp-dir-path">{dir}</span>
                <button className="btn ghost" onClick={() => void removeDir(dir)}>
                  移除
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-title">壁纸表现</div>

        <label className="slider-row">
          <span className="slider-label">遮罩浓度</span>
          <input
            type="range"
            min={0}
            max={100}
            value={config.dim}
            onChange={(e) => void setStyle({ dim: Number(e.target.value) })}
          />
          <span className="slider-value">{config.dim}%</span>
        </label>

        <label className="slider-row">
          <span className="slider-label">模糊</span>
          <input
            type="range"
            min={0}
            max={40}
            value={config.blur}
            onChange={(e) => void setStyle({ blur: Number(e.target.value) })}
          />
          <span className="slider-value">{config.blur}px</span>
        </label>
      </section>

      <section className="panel">
        <div className="panel-title">界面</div>

        <div className="switch-row">
          <span className="switch-label">动效</span>
          <button
            className={"switch" + (motion ? " on" : "")}
            onClick={() => void patch({ reduceMotion: motion })}
            aria-label="界面动效"
          >
            <span className="switch-knob" />
          </button>
        </div>
        <div className="switch-row">
          <span className="switch-label">顶栏常显</span>
          <button
            className={"switch" + (alwaysShowTopbar ? " on" : "")}
            onClick={() => void patch({ alwaysShowTopbar: !alwaysShowTopbar })}
            aria-label="顶栏常显"
          >
            <span className="switch-knob" />
          </button>
        </div>
        <div className="switch-row">
          <span className="switch-label">空态收起播放条</span>
          <button
            className={"switch" + (autoHidePlaybar ? " on" : "")}
            onClick={() => void patch({ autoHidePlaybar: !autoHidePlaybar })}
            aria-label="空态收起播放条"
          >
            <span className="switch-knob" />
          </button>
        </div>
      </section>

      <LyricSettings />
    </>
  );
}

const CACHE_LIMITS = [
  { value: 0, label: "不缓存" },
  { value: 1024, label: "1 GB" },
  { value: 8192, label: "8 GB" },
  { value: 32768, label: "32 GB" },
  { value: 65536, label: "64 GB" }
];

interface StorageItem {
  key: string;
  label: string;
  bytes: number;
}

interface JunkItem {
  key: string;
  label: string;
  hint: string;
  bytes: number;
  count: number;
}

interface JunkReport {
  totalBytes: number;
  items: JunkItem[];
}

function formatMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return (mb / 1024).toFixed(1) + " GB";
  /* 日志这类只有几十 KB，四舍五入成 0 MB 会让人以为没有。 */
  if (mb >= 1) return Math.round(mb) + " MB";
  return Math.max(0, Math.round(bytes / 1024)) + " KB";
}

function Playback() {
  const { accounts } = useAccounts();
  const value = useSettings((s) => s.value);
  const patch = useSettings((s) => s.patch);
  const [cacheStats, setCacheStats] = useState<{ entries: number; bytes: number; limitBytes: number } | null>(null);
  const dlRows = useDownloads((s) => s.rows);

  useEffect(() => {
    void window.aurora?.cache.stats().then(setCacheStats);
    useDownloads.getState().init();
  }, []);

  /* 有档位概念的平台才列出来；本机是本地文件，没有音质可选。 */
  const soundProviders = value.providerOrder.filter((id) => (QUALITY_TIERS[id]?.length ?? 0) > 0);

  return (
    <>
      <h1 className="page-title">播放与音质</h1>

      <section className="panel">
        <div className="panel-title">音质<span className="panel-note">档位由账号权限决定。</span></div>
        {soundProviders.map((id) => {
          /* 账号拿不到的档不画出来：画了就等于「选了之后静默降级」。 */
          const usable = usableTiers(id, accounts[id] ?? null);
          const wanted =
            value.qualityByProvider[id] ??
            (usable.some((q) => q.key === value.quality) ? value.quality : QUALITY_DEFAULT[id]);
          /* 权限变了（会员到期之类）时，选中项落到还有的最高一档，不指向不存在的按钮。 */
          const current = usable.some((q) => q.key === wanted) ? wanted : usable[usable.length - 1]?.key ?? wanted;
          return (
            <div className="quality-row" key={id}>
              <span className="quality-name">
                <ProviderLogos ids={[id]} size={13} />
                {SOURCE_LABEL[id as keyof typeof SOURCE_LABEL] ?? id}
              </span>
              <div className="quality-tiers">
                {usable.map((q) => (
                  <button
                    key={q.key}
                    className={"seg-btn" + (current === q.key ? " on" : "")}
                    onClick={() =>
                      void patch({ qualityByProvider: { ...value.qualityByProvider, [id]: q.key } })
                    }
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </section>

      <section className="panel">
        <div className="panel-title">行为</div>

        <div className="switch-row">
          <span className="switch-label">记住播放位置</span>
          <button
            className={"switch" + (value.rememberPosition ? " on" : "")}
            onClick={() => void patch({ rememberPosition: !value.rememberPosition })}
            aria-label="记住播放位置"
          >
            <span className="switch-knob" />
          </button>
        </div>

        <div className="switch-row">
          <span className="switch-label">关闭窗口时收进托盘</span>
          <button
            className={"switch" + (value.closeToTray ? " on" : "")}
            onClick={() => void patch({ closeToTray: !value.closeToTray })}
            aria-label="关闭窗口时收进托盘"
          >
            <span className="switch-knob" />
          </button>
        </div>

        <div className="switch-row">
          <span className="switch-label">连播时淡入淡出</span>
          <button
            className={"switch" + (value.crossfade ? " on" : "")}
            onClick={() => void patch({ crossfade: !value.crossfade })}
            aria-label="连播时淡入淡出"
          >
            <span className="switch-knob" />
          </button>
        </div>

        <div className="switch-row">
          <span className="switch-label">播放时阻止系统睡眠</span>
          <button
            className={"switch" + (value.preventSleepWhilePlaying ? " on" : "")}
            onClick={() => void patch({ preventSleepWhilePlaying: !value.preventSleepWhilePlaying })}
            aria-label="播放时阻止系统睡眠"
          >
            <span className="switch-knob" />
          </button>
        </div>

        <div className="panel-title">界面</div>
        <div className="seg">
          {ZOOM_LEVELS.map((item) => (
            <button
              key={item.value}
              className={"seg-btn" + (value.zoomFactor === item.value ? " on" : "")}
              onClick={() => void patch({ zoomFactor: item.value })}
              aria-label={"界面缩放 " + item.label}
            >
              {item.label}
            </button>
          ))}
        </div>

        <label className="slider-row">
          <span className="slider-label">音量</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(value.volume * 100)}
            onChange={(e) => void patch({ volume: Number(e.target.value) / 100 })}
          />
          <span className="slider-value">{Math.round(value.volume * 100)}%</span>
        </label>
      </section>

      <PlaybackExtras />

      <section className="panel">
        <div className="panel-title">下载</div>
        <div className="cache-row">
          <span className="cache-text">
            {dlRows.length === 0 ? "还没有下载" : "共 " + dlRows.length + " 首，默认存在音乐文件夹的 Aurora 目录"}
          </span>
          <button className="ghost-btn" data-act="download-dir" onClick={() => void window.aurora?.download.openDir()}>
            打开文件夹
          </button>
        </div>
        {dlRows.slice(0, 6).map((row) => (
          <div className="cache-row" key={row.key}>
            <span className="cache-text">
              {row.title +
                " · " +
                (row.state === "done"
                  ? formatMb(row.bytes)
                  : row.state === "failed"
                    ? "失败"
                    : row.state === "pending"
                      ? "排队中"
                      : formatMb(row.bytes) + " / 下载中")}
            </span>
            <span className="dl-acts">
              {row.state === "done" && (
                <button className="ghost-btn" onClick={() => void window.aurora?.download.reveal(row.key)}>
                  定位
                </button>
              )}
              <button className="ghost-btn" onClick={() => useDownloads.getState().remove(row.key)}>
                移除
              </button>
            </span>
          </div>
        ))}
        <div className="panel-title">在线缓存</div>
        <div className="cache-row">
          <span className="cache-text">
            {cacheStats
              ? "已用 " + formatMb(cacheStats.bytes) + " · " + cacheStats.entries + " 首"
              : "正在读取用量"}
          </span>
          <button
            className="ghost-btn"
            data-act="cache-clear"
            onClick={() => {
              void window.aurora?.cache.clear().then(() => {
                void window.aurora?.cache.stats().then(setCacheStats);
              });
            }}
          >
            清除缓存
          </button>
        </div>
        <div className="seg">
          {CACHE_LIMITS.map((item) => (
            <button
              key={item.value}
              className={"seg-btn" + (value.mediaCacheLimitMb === item.value ? " on" : "")}
              onClick={() => {
                void window.aurora?.cache.setLimit(item.value).then(() => {
                  void patch({ mediaCacheLimitMb: item.value });
                  void window.aurora?.cache.stats().then(setCacheStats);
                });
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}

function Sources() {
  const value = useSettings((s) => s.value);
  const patch = useSettings((s) => s.patch);
  const setView = useView((s) => s.setView);
  const { accounts } = useAccounts();

  const enabledOf = (id: string) => id === "local" || value.enabledProviders.includes(id);
  const toggleEnabled = (id: string) => {
    if (id === "local") return;
    const set = new Set(value.enabledProviders);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    /* 回按 providerOrder 排，而不是 append：否则停用再启用会把这家踢到取流末位。 */
    const ordered = value.providerOrder.filter((pid) => set.has(pid));
    for (const pid of set) if (!ordered.includes(pid)) ordered.push(pid);
    void patch({ enabledProviders: ordered });
  };

  const move = (index: number, delta: number) => {
    const next = [...value.providerOrder];
    const to = index + delta;
    if (to < 0 || to >= next.length) return;
    [next[index], next[to]] = [next[to], next[index]];
    void patch({ providerOrder: next });
  };

  return (
    <>
      <h1 className="page-title">平台与优先级</h1>

      <section className="panel">
        <div className="panel-title">平台与优先级<span className="panel-note">停用后不参与搜索与取流。</span></div>
        <div className="src-list">
          {value.providerOrder.map((id, i) => {
            const acct = id === "local" ? undefined : accounts[id];
            const state =
              id === "local"
                ? "本地文件"
                : acct === undefined
                  ? "读取中…"
                  : acct === null
                    ? "未接入"
                    : acct.loggedIn
                      ? (acct.nickname ?? "已登录")
                      : "未登录";
            const on = enabledOf(id);
            return (
              <div className={"src-row" + (on ? "" : " off")} key={id}>
                <span className="src-order">{i + 1}</span>
                <span className="src-logo"><ProviderLogos ids={[id]} size={13} /></span>
                <span className="src-name">{SOURCE_LABEL[id as SourceId]}</span>
                <span className="src-state">
                  <span>{on ? state : "已停用"}</span>
                  {on && id !== "local" && acct && !acct.loggedIn && (
                    <button className="src-login" onClick={() => setView("account")}>
                      去登录
                    </button>
                  )}
                </span>
                <button
                  className={"switch" + (on ? " on" : "")}
                  data-src={id}
                  aria-label={"启用 " + SOURCE_LABEL[id as SourceId]}
                  onClick={() => toggleEnabled(id)}
                >
                  <span className="switch-knob" />
                </button>
                <button className="icon-btn" aria-label="上移" onClick={() => move(i, -1)}>
                  <span className="src-arrow">↑</span>
                </button>
                <button className="icon-btn" aria-label="下移" onClick={() => move(i, 1)}>
                  <span className="src-arrow">↓</span>
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}

/** 发行说明是 Markdown，这条信息栏只做最轻的清洗：去标题井号、列表转点、链接留字。 */
function cleanNotes(raw: string): string {
  return raw
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/^\s*[-*]\s+/gm, "· ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*/g, "")
    .trim();
}

function About() {
  const v = window.aurora?.versions;
  const platform = window.aurora?.platform;
  const [version, setVersion] = useState("—");
  const [upd, setUpd] = useState<UpdateState>({ status: "idle" });
  const [storage, setStorage] = useState<{ totalBytes: number; items: StorageItem[] } | null>(null);
  const [diag, setDiag] = useState("");
  const [junkOpen, setJunkOpen] = useState(false);
  const [junk, setJunk] = useState<JunkReport | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [junkBusy, setJunkBusy] = useState(false);
  const [junkMsg, setJunkMsg] = useState("");

  useEffect(() => {
    void window.aurora?.app.version().then(setVersion);
    void window.aurora?.updater.get().then(setUpd);
    void window.aurora?.app.storage().then(setStorage);
    return window.aurora?.updater.onState(setUpd);
  }, []);

  const openJunk = () => {
    setJunkOpen(true);
    setJunk(null);
    setPicked([]);
    setJunkMsg("");
    void window.aurora?.app.junkScan().then((report) => {
      setJunk(report);
      setPicked(report.items.filter((item) => item.bytes > 0).map((item) => item.key));
    });
  };

  const runJunk = async () => {
    if (!window.aurora || picked.length === 0) return;
    setJunkBusy(true);
    setJunkMsg("");
    const result = await window.aurora.app.junkClear(picked);
    setJunkBusy(false);
    setPicked([]);
    setJunkMsg(
      "已释放 " +
        formatMb(result.freedBytes) +
        (result.failed.length > 0 ? "，有几项正被占用，下次启动再清。" : "。部分缓存要下次启动才会重建。")
    );
    void window.aurora.app.storage().then(setStorage);
    void window.aurora.app.junkScan().then(setJunk);
  };

  const busy = upd.status === "checking" || upd.status === "downloading";
  const label = (() => {
    switch (upd.status) {
      case "disabled":
        return upd.reason;
      case "checking":
        return "正在检查更新";
      case "latest":
        return "已是最新版本";
      case "available":
        return "发现新版本 " + upd.version + (upd.size ? " · " + formatMb(upd.size) : "");
      case "downloading":
        return "正在下载 " + Math.round(upd.percent) + "%" + (upd.bps > 0 ? " · " + formatMb(upd.bps) + "/s" : "");
      case "ready":
        return upd.version + " 已就绪，重启后安装";
      case "manual":
        return upd.version + " 是新仓库的起点，旧版本不会再自动升级";
      case "error":
        return upd.message;
      default:
        return "尚未检查";
    }
  })();

  const act = () => {
    if (upd.status === "available") return void window.aurora?.updater.download();
    if (upd.status === "ready") return void window.aurora?.updater.install();
    if (upd.status === "manual") return void window.aurora?.updater.openDownload(upd.url);
    if (!busy) void window.aurora?.updater.check();
  };
  const actLabel =
    upd.status === "available"
      ? "下载更新"
      : upd.status === "ready"
        ? "重启并安装"
        : upd.status === "manual"
          ? "去下载"
          : upd.status === "error"
            ? "重试"
            : "检查更新";

  return (
    <>
      <h1 className="page-title">Aurora</h1>

      <section className="panel">
        <div className="about-grid">
          <span>版本</span>
          <span>{version}</span>
          <span>Electron</span>
          <span>{v?.electron ?? "—"}</span>
          <span>Chromium</span>
          <span>{v?.chrome ?? "—"}</span>
          <span>Node</span>
          <span>{v?.node ?? "—"}</span>
          <span>平台</span>
          <span>{platform ?? "—"}</span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-title">更新</div>
        <div className="upd-row">
          <span className="upd-status">项目重构：新版迁到 aurora-next，旧版本不再自动升级</span>
          <button
            className="ghost-btn"
            data-act="new-release"
            onClick={() => void window.aurora?.updater.openDownload()}
          >
            下载新版
          </button>
        </div>
        <div className="upd-row">
          <span className="upd-status">{label}</span>
          <button
            className="ghost-btn"
            data-act="update"
            disabled={busy || upd.status === "disabled"}
            onClick={act}
          >
            {actLabel}
          </button>
        </div>
        {upd.status === "downloading" && (
          <>
            <div className="upd-bar">
              <span className="upd-fill" style={{ width: upd.percent + "%" }} />
            </div>
            <div className="upd-meta">
              {formatMb(upd.transferred)} / {formatMb(upd.total)}
              {upd.source ? "　·　来自 " + upd.source : ""}
            </div>
          </>
        )}
        {upd.status === "available" && upd.notes && (
          <div className="upd-notes">{cleanNotes(upd.notes)}</div>
        )}
      </section>

      <StartSettings />

      <section className="panel">
        <div className="panel-title">存储</div>
        <div className="cache-row">
          <span className="cache-text">
            {storage ? "数据目录已用 " + formatMb(storage.totalBytes) : "正在读取用量"}
          </span>
          <button className="ghost-btn" data-act="junk-open" onClick={openJunk}>
            清理垃圾
          </button>
          <button
            className="ghost-btn"
            data-act="diagnostics"
            onClick={() => {
              void window.aurora?.app.diagnostics().then((file) => {
                setDiag(file ? "已导出 " + file.split(/[\\/]/).pop() : "导出失败");
              });
            }}
          >
            导出诊断
          </button>
        </div>
        {storage && (
          <div className="storage-list">
            {storage.items.map((item) => (
              <div className="storage-item" key={item.key}>
                <span>{item.label}</span>
                <span>{formatMb(item.bytes)}</span>
              </div>
            ))}
          </div>
        )}
        <div className="panel-desc">
          {diag || "含版本、平台与存储占用，不含登录凭据。"}
        </div>
      </section>
      <section className="panel">
        <div className="panel-title">本地<span className="panel-note">数据目录含登录凭据与配置，日志用于反馈问题。</span></div>
        <div className="about-acts">
          <button className="ghost-btn" onClick={() => void window.aurora?.app.openUserData()}>
            打开数据目录
          </button>
          <button className="ghost-btn" data-act="open-logs" onClick={() => void window.aurora?.app.openLogs()}>
            打开日志目录
          </button>
          <button
            className="ghost-btn"
            onClick={() => void window.aurora?.app.openExternal("https://github.com/LN334/aurora")}
          >
            开源仓库
          </button>
        </div>
      </section>

      {junkOpen && (
        <Modal title="清理垃圾" onClose={() => setJunkOpen(false)}>
          <div className="junk-body">
            {junk ? (
              <div className="junk-list">
                {junk.items.map((item) => (
                  <label className={"junk-row" + (item.bytes === 0 ? " empty" : "")} key={item.key}>
                    <input
                      type="checkbox"
                      checked={picked.includes(item.key)}
                      disabled={item.bytes === 0}
                      onChange={(event) => {
                        setPicked((now) =>
                          event.target.checked ? [...now, item.key] : now.filter((key) => key !== item.key)
                        );
                      }}
                    />
                    <span className="junk-name">
                      {item.label}
                      <span className="junk-hint">{item.hint}</span>
                    </span>
                    <span className="junk-size">{formatMb(item.bytes)}</span>
                  </label>
                ))}
              </div>
            ) : (
              <div className="junk-scanning">正在统计…</div>
            )}
            {junkMsg && <div className="junk-msg">{junkMsg}</div>}
            <div className="modal-acts">
              <span className="junk-total">
                {junk
                  ? picked.length === 0
                    ? "未选择"
                    : "可清理 " +
                      formatMb(junk.items.filter((i) => picked.includes(i.key)).reduce((sum, i) => sum + i.bytes, 0))
                  : ""}
              </span>
              <button className="btn ghost" onClick={() => setJunkOpen(false)}>
                关闭
              </button>
              <button
                className="modal-ok"
                data-act="junk-run"
                disabled={junkBusy || picked.length === 0}
                onClick={() => void runJunk()}
              >
                {junkBusy ? "正在清理" : "清理"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
/** 全局快捷键。列表即真相：`src/features/player/useHotkeys.ts` 改了这里要一起改。 */
const HOTKEYS: { name: string; keys: string[] }[] = [
  { name: "播放 / 暂停", keys: ["空格"] },
  { name: "上一首", keys: ["←"] },
  { name: "下一首", keys: ["→"] },
  { name: "音量加 / 减", keys: ["↑", "↓"] },
  { name: "喜欢当前这首歌", keys: ["L"] },
  { name: "静音 / 取消静音", keys: ["M"] },
  { name: "选中搜索结果并播放", keys: ["回车"] },
  { name: "在搜索结果之间移动", keys: ["↑", "↓"] },
  { name: "收起搜索", keys: ["Esc"] },
  { name: "唤出搜索", keys: ["Ctrl", "K"] },
  { name: "后退", keys: ["Alt", "←"] },
  { name: "前进", keys: ["Alt", "→"] },
];

function Hotkeys() {
  return (
    <>
      <h1 className="page-title">快捷键</h1>

      <section className="panel">
        <div className="panel-title">播放<span className="panel-note">输入框聚焦时空格与方向键让位；Ctrl+K 与 Alt+←/→ 随时可用。</span></div>
        <div className="keys">
          {HOTKEYS.map((k) => (
            <div className="keys-row" key={k.name}>
              <span className="keys-name">{k.name}</span>
              <span className="keys-combo">
                {k.keys.map((key) => (
                  <kbd key={key}>{key}</kbd>
                ))}
              </span>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

export function SettingsPage() {
  const section = useView((s) => s.section);

  return (
    <div className="settings">
      <div className="settings-body">
        {section === "appearance" && <Appearance />}
        {section === "playback" && <Playback />}
        {section === "sources" && <Sources />}
        {section === "hotkeys" && <Hotkeys />}
        {section === "about" && <About />}
      </div>
    </div>
  );
}
