import { contextBridge, ipcRenderer } from "electron";

const wallpaper = {
  state: () => ipcRenderer.invoke("wallpaper:state"),
  refresh: () => ipcRenderer.invoke("wallpaper:refresh"),
  addDir: () => ipcRenderer.invoke("wallpaper:addDir"),
  removeDir: (dir: string) => ipcRenderer.invoke("wallpaper:removeDir", dir),
  setActive: (id: string | null) => ipcRenderer.invoke("wallpaper:setActive", id),
  setStyle: (style: { dim?: number; blur?: number }) => ipcRenderer.invoke("wallpaper:setStyle", style),
  reveal: (id: string) => ipcRenderer.invoke("wallpaper:reveal", id),
  urlFor: (id: string) => "aurora-wallpaper://" + id,
};

/** 在线音频缓存：设置页读占用、清除、改上限。 */
const cache = {
  stats: () => ipcRenderer.invoke("cache:stats"),
  clear: () => ipcRenderer.invoke("cache:clear"),
  setLimit: (megabytes: number) => ipcRenderer.invoke("cache:setLimit", megabytes)
};

/** 桌面歌词窗与主窗共用同一份 preload：主窗推快照与时钟，歌词窗收并回报矩形。 */
const lyric = {
  toggle: () => ipcRenderer.invoke("lyric:toggle"),
  state: () => ipcRenderer.invoke("lyric:state"),
  snapshot: () => ipcRenderer.invoke("lyric:snapshot-get"),
  setLocked: (locked: boolean) => ipcRenderer.invoke("lyric:setLocked", locked),
  close: () => ipcRenderer.send("lyric:close"),
  push: (snapshot: unknown) => ipcRenderer.send("lyric:push", snapshot),
  clock: (clock: unknown) => ipcRenderer.send("lyric:clock", clock),
  hitArea: (rect: unknown) => ipcRenderer.send("lyric:hitArea", rect),
  toolbarArea: (rect: unknown) => ipcRenderer.send("lyric:toolbarArea", rect),
  command: (name: "toggle" | "next" | "prev") => ipcRenderer.send("lyric:command", name),
  onSnapshot: (cb: (snapshot: unknown) => void) => {
    const handler = (_e: unknown, value: unknown) => cb(value);
    ipcRenderer.on("lyric:snapshot", handler);
    return () => ipcRenderer.off("lyric:snapshot", handler);
  },
  onClock: (cb: (clock: unknown) => void) => {
    const handler = (_e: unknown, value: unknown) => cb(value);
    ipcRenderer.on("lyric:clock", handler);
    return () => ipcRenderer.off("lyric:clock", handler);
  },
  onHover: (cb: (hovering: boolean) => void) => {
    const handler = (_e: unknown, value: unknown) => cb(value === true);
    ipcRenderer.on("lyric:hover", handler);
    return () => ipcRenderer.off("lyric:hover", handler);
  },
  onStatus: (cb: (status: unknown) => void) => {
    const handler = (_e: unknown, value: unknown) => cb(value);
    ipcRenderer.on("lyric:status", handler);
    return () => ipcRenderer.off("lyric:status", handler);
  },
  onCommand: (cb: (name: string) => void) => {
    const handler = (_e: unknown, value: unknown) => cb(String(value));
    ipcRenderer.on("lyric:command", handler);
    return () => ipcRenderer.off("lyric:command", handler);
  },
  onPrefs: (cb: (prefs: unknown) => void) => {
    const handler = (_e: unknown, value: unknown) => cb(value);
    ipcRenderer.on("lyric:prefs", handler);
    return () => ipcRenderer.off("lyric:prefs", handler);
  },
};
const settings = {
  get: () => ipcRenderer.invoke("settings:get"),
  patch: (patch: Record<string, unknown>) => ipcRenderer.invoke("settings:patch", patch),
  exportTo: () => ipcRenderer.invoke("settings:export"),
  importFrom: () => ipcRenderer.invoke("settings:import"),
};

const local = {
  state: () => ipcRenderer.invoke("local:state"),
  addDir: () => ipcRenderer.invoke("local:addDir"),
  removeDir: (dir: string) => ipcRenderer.invoke("local:removeDir", dir),
  rescan: () => ipcRenderer.invoke("local:rescan"),
  reveal: (file: string) => ipcRenderer.invoke("local:reveal", file),
};

const updater = {
  get: () => ipcRenderer.invoke("update:get"),
  check: () => ipcRenderer.invoke("update:check"),
  download: () => ipcRenderer.invoke("update:download"),
  install: () => ipcRenderer.invoke("update:install"),
  openDownload: (url?: string) => ipcRenderer.invoke("update:open-download", url ?? ""),
  onState: (cb: (state: unknown) => void) => {
    const handler = (_e: unknown, state: unknown) => cb(state);
    ipcRenderer.on("update:state", handler);
    return () => ipcRenderer.removeListener("update:state", handler);
  },
};

const provider = {
  caps: () => ipcRenderer.invoke("provider:caps"),
  call: (id: string, method: string, args?: unknown[]) =>
    ipcRenderer.invoke("provider:call", { provider: id, method, args }),
  probe: (url: string) => ipcRenderer.invoke("provider:probe", url),
};

/** 托盘与任务栏缩略图：主进程发播放命令，渲染层执行并把播放状态回推。 */
const tray = {
  onCommand: (cb: (command: "toggle" | "next" | "prev") => void) => {
    const handler = (_e: unknown, value: unknown) => cb(value as "toggle" | "next" | "prev");
    ipcRenderer.on("tray:command", handler);
    return () => ipcRenderer.off("tray:command", handler);
  },
  setPlaying: (playing: boolean) => ipcRenderer.send("tray:playing", playing)
};

/** 原生系统媒体控件：状态推给主进程，按钮与拖动收回来。 */
const smtc = {
  report: (state: unknown) => ipcRenderer.send("smtc:state", state),
  onEvent: (cb: (event: unknown) => void) => {
    const handler = (_e: unknown, value: unknown) => cb(value);
    ipcRenderer.on("smtc:event", handler);
    return () => ipcRenderer.off("smtc:event", handler);
  }
};

contextBridge.exposeInMainWorld("aurora", {
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
  window: {
    minimize: () => ipcRenderer.send("win:minimize"),
    toggleMaximize: () => ipcRenderer.send("win:toggle-maximize"),
    close: () => ipcRenderer.send("win:close"),
    toggleFullscreen: () => ipcRenderer.send("win:toggle-fullscreen"),
  },
  wallpaper,
  lyric,
  tray,
  smtc,
  cache,
  local,
  provider,
  updater,
  settings,
  download: {
    list: () => ipcRenderer.invoke("download:list"),
    start: (request: unknown) => ipcRenderer.invoke("download:start", request),
    local: (key: string) => ipcRenderer.invoke("download:local", key),
    remove: (key: string) => ipcRenderer.invoke("download:remove", key),
    openDir: () => ipcRenderer.invoke("download:openDir"),
    reveal: (key: string) => ipcRenderer.invoke("download:reveal", key),
    onState: (cb: (rows: unknown[]) => void) => {
      const handler = (_e: unknown, rows: unknown[]) => cb(rows);
      ipcRenderer.on("download:state", handler as never);
      return () => ipcRenderer.removeListener("download:state", handler as never);
    },
  },
  app: {
    autostart: (value?: boolean) => ipcRenderer.invoke("app:autostart", value),
    openUserData: () => ipcRenderer.invoke("app:openUserData"),
    openLogs: () => ipcRenderer.invoke("app:openLogs"),
    openExternal: (url: string) => ipcRenderer.invoke("app:openExternal", url),
    version: () => ipcRenderer.invoke("app:version"),
    storage: () => ipcRenderer.invoke("app:storage"),
    diagnostics: () => ipcRenderer.invoke("app:diagnostics"),
    junkScan: () => ipcRenderer.invoke("app:junk-scan"),
    junkClear: (keys: string[]) => ipcRenderer.invoke("app:junk-clear", keys),
    log: (scope: string, message: string) => ipcRenderer.invoke("app:log", scope, message),
  },
});
