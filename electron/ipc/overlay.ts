import { ipcMain } from 'electron'
import type { MediaCommand } from '../tray'
import {
  pushOverlayClock,
  pushOverlayState,
  setHitArea as setOverlayHitArea,
  setToolbarArea as setOverlayToolbarArea,
  setLocked as setOverlayLocked,
  setLyricSize,
  setOverlaySuppressed,
  status as overlayStatus,
  toggleOverlay,
  type OverlayClock,
  type OverlayLine,
  type OverlayState
} from '../lyrics-overlay'

const COMMANDS: readonly MediaCommand[] = ['toggle', 'next', 'prev']

/** 数字字段的信任边界：只收有限数，缺的按 null/0 处理。 */
function seconds(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0
}

function text(value: unknown, limit: number): string {
  return typeof value === 'string' ? value.slice(0, limit) : ''
}

/**
 * 重建整份歌词时间轴。
 *
 * 这是渲染进程跨信任边界送来的数据，不能原样使用：行数、单行长度、逐字段数
 * 各有上限，畸形项直接丢掉。上限按人类歌词取（一首歌通常一百多行），但仍给
 * 到 2000 行，免得长录音把窗口撑住。
 */
function overlayLines(value: unknown): OverlayLine[] {
  if (!Array.isArray(value)) return []
  const lines: OverlayLine[] = []
  for (const item of value.slice(0, 2000)) {
    if (!item || typeof item !== 'object') continue
    const line = item as Partial<OverlayLine>
    if (typeof line.text !== 'string') continue
    lines.push({
      time: seconds(line.time),
      text: line.text.slice(0, 400),
      translation: typeof line.translation === 'string' ? line.translation.slice(0, 400) : null,
      words: Array.isArray(line.words)
        ? line.words
            .filter(
              (word): word is { at: number; text: string } =>
                Boolean(word) && typeof word.at === 'number' && typeof word.text === 'string'
            )
            .slice(0, 400)
            .map((word) => ({ at: Math.max(0, seconds(word.at)), text: word.text.slice(0, 64) }))
        : []
    })
  }
  return lines
}

/**
 * 桌面歌词窗的 IPC 入口：开关、锁定、命中框、歌词推送，以及把工具条上的
 * 播放命令转回主窗。
 *
 * `sendCommand` 就是托盘和任务栏缩略图按钮在用的那条通道，桌面歌词不另开
 * 一套播放语义，免得三处的「上一首」行为慢慢长歪。
 */
export function registerOverlayIpc(sendCommand: (command: MediaCommand) => void): void {
  ipcMain.handle('overlay:toggle', (_event, enabled: unknown) =>
    toggleOverlay(typeof enabled === 'boolean' ? enabled : undefined)
  )

  ipcMain.handle('overlay:status', () => overlayStatus())

  ipcMain.handle('overlay:setLocked', (_event, locked: unknown) => setOverlayLocked(Boolean(locked)))
  /* 锁定态下只让工具栏那一块接鼠标，其余穿透。 */
  ipcMain.handle('overlay:setToolbarArea', (_event, rect: unknown) => setOverlayToolbarArea(rect))

  // The strip reports where its words are; the main process polls the cursor
  // against that box so a locked window takes the mouse only over the lyrics.
  ipcMain.handle('overlay:hit-area', (_event, rect: unknown) => setOverlayHitArea(rect))

  ipcMain.handle('overlay:setSize', (_event, size: unknown) => setLyricSize(Number(size)))

  // 舞台是全屏歌词，桌面歌词这时候该让开；渲染层开关舞台时转进来。
  ipcMain.handle('overlay:setSuppressed', (_event, suppressed: unknown) => {
    setOverlaySuppressed(Boolean(suppressed))
    return overlayStatus()
  })

  ipcMain.handle('overlay:close', () => {
    toggleOverlay(false)
    return overlayStatus()
  })

  ipcMain.handle('overlay:command', (_event, command: unknown) => {
    if (!COMMANDS.includes(command as MediaCommand)) return false
    sendCommand(command as MediaCommand)
    return true
  })

  ipcMain.handle('overlay:push', (_event, state: unknown) => {
    // Renderer input crossing a trust boundary, so the shape is rebuilt here
    // rather than trusted from the message.
    if (!state || typeof state !== 'object') return false
    const candidate = state as Partial<OverlayState>
    pushOverlayState({
      // 整份时间轴，桌面窗自己走时钟、自己切行；这里只负责把数据洗干净。
      lines: overlayLines(candidate.lines),
      title: text(candidate.title, 200),
      artist: text(candidate.artist, 200),
      duration: seconds(candidate.duration),
      accent: text(candidate.accent, 32)
    })
    return true
  })

  /*
   * 高频通道：只有位置与是否在放。
   *
   * 和整份快照分开，是为了让 4Hz 的锚点不必每次重发整份歌词；桌面窗收到后
   * 用本地时钟外推，行切换在窗口自己的帧循环里完成。
   */
  ipcMain.handle('overlay:clock', (_event, clock: unknown) => {
    if (!clock || typeof clock !== 'object') return false
    const candidate = clock as Partial<OverlayClock>
    pushOverlayClock({
      position: seconds(candidate.position),
      playing: Boolean(candidate.playing)
    })
    return true
  })
}
