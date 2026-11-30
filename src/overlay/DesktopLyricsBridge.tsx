import { useEffect, useRef } from 'react'
import { bridge, isNative } from '../bridge'
import type { Lyrics } from '../features/lyrics/lrc'
import { engine } from '../features/player/engine'
import { usePlayer } from '../features/player/store'
import type { OverlayLine } from '../env'
import type { Track } from '../types'

interface DesktopLyricsBridgeProps {
  lyrics: Lyrics
  track: Track | null
  playing: boolean
  /** Whether the desktop lyric window is on screen. Pushing while it is closed is waste. */
  overlayOpen: boolean
}

/** 把 lrc 时间轴投影成跨进程能传的最小形状：只留窗口真正画的东西。 */
function projectLines(lyrics: Lyrics): OverlayLine[] {
  if (lyrics.empty) return []
  return lyrics.lines.map((line) => ({
    time: line.time,
    text: line.text,
    translation: line.translation ?? null,
    words: (line.words ?? []).map((word) => ({ at: word.time, text: word.text }))
  }))
}

/**
 * Feeds the desktop lyric window.
 *
 * 两条通道，频率与职责分开：
 *
 *  - **快照**：整份歌词时间轴 + 曲目信息。只在切歌、歌词加载、封面主色变化
 *    时推一次。
 *  - **时钟**：位置与是否在放。播放中 8Hz 推一次，暂停时按位置变化推。窗口
 *    收到后以本地 `performance.now()` 外推。
 *
 * 上一版是「当前行变了才推」，而当前行来自主窗 store 的 position；主窗在后台
 * 时这个值 250ms 才更新一次，行切换因此最多晚四分之一秒，再叠上 460ms 的入场
 * 动画，就是用户说的「跟不上」。整份时间轴过去之后，切行发生在桌面窗自己的
 * 帧循环里，与主窗的位置节流脱钩；这里只负责把锚点按时喂过去。
 *
 * Renders nothing: it exists purely to project player state into the overlay window.
 */
export function DesktopLyricsBridge({ lyrics, track, playing, overlayOpen }: DesktopLyricsBridgeProps) {
  const duration = usePlayer((state) => state.duration)
  /*
   * 4Hz 的重渲染，只用来触发时钟推送。
   *
   * 订阅 position 本身会 60Hz 重渲染；取整到四分之一秒之后，主窗可见时每秒
   * 渲染四次，主窗隐藏时正好跟上 250ms 一次的位置更新。
   */
  const quarter = usePlayer((state) => Math.floor(state.position * 4))
  /** 上一次快照的原料。歌不变、封面色不变时不再重推整份时间轴。 */
  const lastSnapshot = useRef<{
    lyrics: Lyrics
    title: string
    artist: string
    duration: number
    accent: string
  } | null>(null)
  const lastClock = useRef<string | null>(null)

  useEffect(() => {
    if (!isNative) return
    if (!overlayOpen) {
      // 窗口关着时没人看；重开时从完整快照重来，别拿半旧的状态接上。
      lastSnapshot.current = null
      return
    }
    const title = track?.title ?? ''
    const artist = track?.artist ?? ''
    // The artwork accent lives in a CSS variable on the player document; reading
    // it here is what lets the sung part of the line match the cover.
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#7d8899'
    const last = lastSnapshot.current
    if (
      last &&
      last.lyrics === lyrics &&
      last.title === title &&
      last.artist === artist &&
      last.duration === duration &&
      last.accent === accent
    ) {
      return
    }
    lastSnapshot.current = { lyrics, title, artist, duration, accent }
    void bridge.overlay.push({
      lines: projectLines(lyrics),
      title,
      artist,
      duration,
      accent
    })
    /*
     * 快照换了就必须重发一次时钟：切歌时 store 的 position 可能还是上一首的
     * 尾数，窗口拿旧锚点配新时间轴会先切到一句话，再被下一帧锚点拉回开头。
     */
    const position = engine.positionNow()
    lastClock.current = `${Math.round(position * 10)}:${playing}`
    void bridge.overlay.pushClock({ position, playing })
  }, [lyrics, track?.title, track?.artist, duration, playing, overlayOpen])

  /*
   * 播放中的时钟：8Hz 读音频元素，不看 store。
   *
   * store 的 position 是给进度条用的，主窗不可见时按 250ms 节流；歌词的锚点
   * 必须比它新。element.currentTime 一直是最新的，8Hz 足以把窗口的本地外推
   * 误差压在 120ms 以内，而两次锚点之间的行切换由窗口自己的帧循环完成。
   */
  useEffect(() => {
    if (!isNative || !overlayOpen || !playing) return
    const push = () => {
      const position = engine.positionNow()
      lastClock.current = `${Math.round(position * 10)}:${playing}`
      void bridge.overlay.pushClock({ position, playing: true })
    }
    push()
    const timer = setInterval(push, 120)
    return () => clearInterval(timer)
  }, [overlayOpen, playing])

  /*
   * 暂停时只在位置变了才推：拖进度条、点歌词跳转都要让窗口重新对表。quarter
   * 订阅在这里当「位置变了」的触发器用，播放中由上面那条 8Hz 的通道负责。
   */
  useEffect(() => {
    if (!isNative || !overlayOpen || playing) return
    const position = engine.positionNow()
    const key = `${Math.round(position * 10)}:false`
    if (key === lastClock.current) return
    lastClock.current = key
    void bridge.overlay.pushClock({ position, playing: false })
  }, [quarter, playing, overlayOpen])

  return null
}
