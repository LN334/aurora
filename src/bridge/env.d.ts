export {};

export type NeteaseQuality =
  | "standard"
  | "higher"
  | "exhigh"
  | "lossless"
  | "hires"
  | "jyeffect"
  | "sky"
  | "jymaster";

export type AppSettings = {
  /** 全局兜底档位；取流实际用 qualityByProvider。 */
  quality: NeteaseQuality;
  /** 按平台保存的档位，键是 provider id。 */
  qualityByProvider: Record<string, string>;
  volume: number;
  rememberPosition: boolean;
  crossfade: boolean;
  providerOrder: string[];
  reduceMotion: boolean;
  enabledProviders: string[];
  onboarded: boolean;
  /** 均衡器开关与 10 段增益（dB）。 */
  eqEnabled: boolean;
  eqGains: number[];
  eqPreset: string;
  /** 关闭主窗时收进系统托盘。 */
  closeToTray: boolean;
  /** 播放时阻止系统因闲置挂起（息屏照旧）。 */
  preventSleepWhilePlaying: boolean;
  /** 界面缩放档。 */
  zoomFactor: number;
  /** 已经提示过「窗口在托盘里」。 */
  trayHintShown: boolean;
  /** 在线音频缓存上限（MB），0 表示关掉。 */
  mediaCacheLimitMb: number;
  /** 桌面歌词锁定（整窗穿透）。 */
  lyricLocked: boolean;
  /** 桌面歌词字号。 */
  lyricSize: number;
  /** 桌面歌词是否显示译文。 */
  lyricTranslation: boolean;
  /** 全局歌词偏移，单位秒；正数让歌词提前出现。 */
  lyricOffsetSec: number;
  /** 新开始播放时的倍速。 */
  defaultRate: number;
  /** 顶栏是否常显。默认收起，鼠标碰窗口顶部才滑下来。 */
  alwaysShowTopbar: boolean;
  /** 未播放时收起播放条，只剩底部一条细线。 */
  autoHidePlaybar: boolean;
};

export type ProviderId = "netease" | "qq" | "kugou" | "qishui" | "bilibili" | "local";

export type ProviderTrack = {
  id: string;
  provider: ProviderId;
  nativeId: string;
  title: string;
  artists: string[];
  album: string;
  albumId: string | null;
  duration: number;
  cover: string | null;
  fee: number;
  artistId: string | null;
  artistIds?: (string | null)[];
};

export type ProviderCover = string | null;

export type ProviderAlbum = {
  id: string;
  provider: ProviderId;
  nativeId: string;
  name: string;
  artist: string;
  cover: ProviderCover;
  year?: number;
  songCount?: number;
};

export type ProviderArtist = {
  id: string;
  provider: ProviderId;
  nativeId: string;
  name: string;
  cover: ProviderCover;
  albumCount?: number;
  songCount?: number;
  briefDesc?: string;
};

export type DownloadRow = {
  key: string;
  title: string;
  artist: string;
  file: string;
  bytes: number;
  state: "pending" | "downloading" | "done" | "failed";
  error?: string;
  at: number;
};

export type ProviderPlaylist = {
  id: string;
  provider: ProviderId;
  nativeId: string;
  name: string;
  creator: string;
  cover: ProviderCover;
  count: number;
  owned: boolean;
};

/** 一条评论。字段与主进程 OnlineComment 对齐。 */
export type CommentItem = {
  id: string;
  author: string;
  avatar: string | null;
  text: string;
  likes: number;
  replies: number;
  /** 秒级 Unix；上游未给为 null。 */
  time: number | null;
  featured: boolean;
};

export type CommentPageWire = {
  comments: CommentItem[];
  total: number | null;
  hasMore: boolean;
  cursor: string;
};

export type CommentWriteWire = { ok: boolean; message: string };
export type ProviderSearch = {
  songs: ProviderTrack[];
  albums: ProviderAlbum[];
  artists: ProviderArtist[];
};

export type ProviderResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string };

/**
 * 取流前探针的结论。
 * resolved=false 表示探针自己没跑完（超时/网络断），此时不能据此判定音源坏了。
 */
export type ProbeInfo = {
  resolved: boolean;
  status: number;
  bytes: number;
  contentType: string;
  /** 上游明确回的是空文件、错误页或 JSON 报错。 */
  fake: boolean;
  reason: string;
};

export type ProviderInfo = {
  id: ProviderId;
  label: string;
  accent: string;
  capabilities: string[];
  /** 用户有没有启用它；没启用时不参与搜索、榜单、推荐与取流。 */
  enabled: boolean;
};

export type ProviderAccount = {
  provider: ProviderId;
  loggedIn: boolean;
  nickname: string | null;
  avatar: string | null;
  vip: boolean;
  /** 0 非会员、1 会员、2 高级会员；上游答不清时 null。 */
  vipTier: number | null;
  level: number;
};

export type ProviderQrSession = {
  key: string;
  image: string;
  url: string;
};

export type ProviderQrStatus = "waiting" | "scanned" | "confirmed" | "expired" | "failed";

export type ProviderQrPoll = {
  status: ProviderQrStatus;
  message?: string;
};

export type WallpaperKind = "image" | "video" | "web" | "scene";

export type WallpaperItem = {
  id: string;
  name: string;
  kind: WallpaperKind;
  size: number;
  origin: "dir" | "we";
  previewId: string | null;
  entryId: string | null;
  pkgId: string | null;
};

export type WallpaperConfig = {
  dirs: string[];
  activeId: string | null;
  dim: number;
  blur: number;
};

export type WallpaperState = {
  config: WallpaperConfig;
  items: WallpaperItem[];
};

/** 本机库：主进程扫描出来的曲目，路径同时是播放身份。 */
export type LocalTrackWire = {
  path: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  dir: string;
  cover?: string;
};

export type LocalLibraryWire = {
  dirs: string[];
  tracks: LocalTrackWire[];
};

export interface LyricWordWire {
  t: number;
  end: number;
  text: string;
}
export interface LyricSnapshotWire {
  lines: { t: number; end: number; text: string; trans?: string; words: LyricWordWire[] }[];
  title: string;
  artist: string;
  duration: number;
  accent: string;
}
export interface LyricClockWire {
  position: number;
  playing: boolean;
}
export interface LyricStatusWire {
  open: boolean;
  locked: boolean;
}
export interface LyricPrefsWire {
  size: number;
  translation: boolean;
}
export type UpdateState =
  | { status: "idle" }
  | { status: "disabled"; reason: string }
  | { status: "checking" }
  | { status: "available"; version: string; notes: string | null; size: number }
  | { status: "latest"; version: string }
  | { status: "downloading"; percent: number; transferred: number; total: number; bps: number; source: string }
  | { status: "ready"; version: string }
  /* 远端版本号比本机还低（项目重构后版本重置）：只提供手动下载入口。 */
  | { status: "manual"; version: string; url: string }
  | { status: "error"; message: string };

declare global {
  interface Window {
    aurora?: {
      platform: string;
      versions: { electron: string; chrome: string; node: string };
      window: {
        minimize: () => void;
        toggleMaximize: () => void;
        close: () => void;
        toggleFullscreen: () => void;
      };
      lyric: {
        toggle: () => Promise<boolean>;
        state: () => Promise<LyricStatusWire>;
        setLocked: (locked: boolean) => Promise<boolean>;
        close: () => void;
        push: (snapshot: LyricSnapshotWire) => void;
        clock: (clock: LyricClockWire) => void;
        hitArea: (rect: { x: number; y: number; width: number; height: number } | null) => void;
        toolbarArea: (rect: { x: number; y: number; width: number; height: number } | null) => void;
        command: (name: "toggle" | "next" | "prev") => void;
        snapshot: () => Promise<LyricSnapshotWire | null>;
        onSnapshot: (cb: (snapshot: LyricSnapshotWire) => void) => () => void;
        onClock: (cb: (clock: LyricClockWire) => void) => () => void;
        onHover: (cb: (hovering: boolean) => void) => () => void;
        onStatus: (cb: (status: LyricStatusWire) => void) => () => void;
        onCommand: (cb: (name: string) => void) => () => void;
        onPrefs: (cb: (prefs: LyricPrefsWire) => void) => () => void;
      };
      wallpaper: {
        state: () => Promise<WallpaperState>;
        refresh: () => Promise<WallpaperState>;
        addDir: () => Promise<WallpaperState>;
        removeDir: (dir: string) => Promise<WallpaperState>;
        setActive: (id: string | null) => Promise<WallpaperState>;
        setStyle: (style: { dim?: number; blur?: number }) => Promise<WallpaperState>;
        reveal: (id: string) => Promise<boolean>;
        urlFor: (id: string) => string;
      };
      local: {
        state: () => Promise<LocalLibraryWire>;
        addDir: () => Promise<LocalLibraryWire>;
        removeDir: (dir: string) => Promise<LocalLibraryWire>;
        rescan: () => Promise<LocalLibraryWire>;
        reveal: (file: string) => Promise<void>;
      };
      provider: {
        caps: () => Promise<ProviderInfo[]>;
        call: <T>(id: string, method: string, args?: unknown[]) => Promise<ProviderResult<T>>;
        /** 拉前 16KB 看上游给的是不是空文件/错误页。探针自己失败时 resolved=false。 */
        probe: (url: string) => Promise<ProbeInfo>;
      };
      settings: {
        get: () => Promise<AppSettings>;
        patch: (patch: Partial<AppSettings>) => Promise<AppSettings>;
        /** 导出为 JSON；取消则返回 null。 */
        exportTo: () => Promise<string | null>;
        /** 从 JSON 导入并返回落盘后的设置；取消或文件不合法返回 null。 */
        importFrom: () => Promise<AppSettings | null>;
      };
      updater: {
        get: () => Promise<UpdateState>;
        check: () => Promise<UpdateState>;
        download: () => Promise<UpdateState>;
        install: () => Promise<boolean>;
        /** 打开下载页；不传地址就开本仓库的 releases 列表。 */
        openDownload: (url?: string) => Promise<void>;
        onState: (cb: (state: UpdateState) => void) => () => void;
      };
      /** 在线音频缓存。 */
      cache: {
        stats: () => Promise<{ entries: number; bytes: number; limitBytes: number }>;
        clear: () => Promise<boolean>;
        setLimit: (megabytes: number) => Promise<number>;
      };
      /** 托盘与任务栏缩略图。 */
      tray: {
        onCommand: (cb: (command: "toggle" | "next" | "prev") => void) => () => void;
        setPlaying: (playing: boolean) => void;
      };
      /** 原生系统媒体控件（Windows 的 SMTC）。 */
      smtc: {
        report: (state: {
          title: string;
          artist: string;
          album: string;
          cover: string | null;
          status: "playing" | "paused" | "stopped";
          canPlay: boolean;
          canPause: boolean;
          canNext: boolean;
          canPrev: boolean;
          shuffle: boolean;
          repeat: "off" | "all" | "one";
          rate: number;
        }) => void;
        onEvent: (
          cb: (
            event:
              | { t: "button"; button: string }
              | { t: "seek"; position: number }
              | { t: "rate"; rate: number }
              | { t: "shuffle"; enabled: boolean }
              | { t: "repeat"; mode: "off" | "all" | "one" }
              | { t: "ready" }
              | { t: "error"; message: string },
          ) => void,
        ) => () => void;
      };
      download: {
        list: () => Promise<DownloadRow[]>;
        start: (request: { key: string; provider: string; nativeId: string; title: string; artist: string }) => Promise<boolean>;
        local: (key: string) => Promise<string | null>;
        remove: (key: string) => Promise<boolean>;
        openDir: () => Promise<string>;
        reveal: (key: string) => Promise<void>;
        onState: (cb: (rows: DownloadRow[]) => void) => () => void;
      };
      app: {
        /** 开机自启。开发态 supported=false，不注册 electron.exe。 */
        autostart: (value?: boolean) => Promise<{ supported: boolean; openAtLogin: boolean }>;
        openUserData: () => Promise<string>;
        openLogs: () => Promise<string>;
        openExternal: (url: string) => Promise<void>;
        version: () => Promise<string>;
        storage: () => Promise<{
          totalBytes: number;
          items: { key: string; label: string; bytes: number }[];
        }>;
        diagnostics: () => Promise<string>;
        /** 清点可删的垃圾：缓存、日志、错误报告与断点残留。 */
        junkScan: () => Promise<{
          totalBytes: number;
          items: { key: string; label: string; hint: string; bytes: number; count: number }[];
        }>;
        junkClear: (keys: string[]) => Promise<{ freedBytes: number; cleared: string[]; failed: string[] }>;
        log: (scope: string, message: string) => Promise<void>;
      };
    };
  }
}
