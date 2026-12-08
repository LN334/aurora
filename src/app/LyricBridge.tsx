import { useEffect, useRef } from "react";
import { usePlayer } from "../features/player/store";
import { useLyrics } from "../features/player/lyrics";
import type { LyricSnapshotWire } from "../bridge/env";

/**
 * 把主窗的播放状态投给桌面歌词窗。
 *
 * 两条通道，频率分开：
 *  - **快照**：整份歌词时间轴 + 曲名 + 时长。切歌、歌词加载完才推一次。
 *  - **时钟**：位置与是否在放。4Hz 一推，桌面窗据此本地外推。
 *
 * 上一版只推「当前行」，而当前行来自主窗节流过的位置，切行最多晚四分之一秒——
 * 整份时间轴过去之后，切行发生在歌词窗自己的帧循环里。
 */
export function LyricBridge() {
  const track = usePlayer((s) => s.track);
  const playing = usePlayer((s) => s.playing);
  const duration = track.duration || 0;
  const { lines } = useLyrics(track);
  /* 取整到四分之一秒再接时钟推送，主窗可见时每秒只算四次。 */
  const quarter = usePlayer((s) => Math.floor(s.progress * (s.track.duration || 1) * 4));
  const last = useRef<{ key: string; lines: number }>({ key: "", lines: -1 });

  useEffect(() => {
    const key = track.id + "|" + duration;
    if (last.current.key === key && last.current.lines === lines.length) return;
    last.current = { key, lines: lines.length };
    const snapshot: LyricSnapshotWire = {
      lines: lines.map((line) => ({
        t: line.t,
        end: line.end,
        text: line.text,
        trans: line.trans ?? undefined,
        words: line.words.map((word) => ({ t: word.t, end: word.end, text: word.text })),
      })),
      title: track.title,
      artist: track.artist,
      duration,
      accent: "",
    };
    window.aurora?.lyric.push(snapshot);
  }, [track, duration, lines]);

  useEffect(() => {
    window.aurora?.lyric.clock({ position: quarter / 4, playing });
  }, [quarter, playing]);

  useEffect(() => {
    return window.aurora?.lyric.onCommand((name) => {
      const player = usePlayer.getState();
      if (name === "toggle") player.toggle();
      if (name === "next") player.next();
      if (name === "prev") player.prev();
    });
  }, []);

  return null;
}
