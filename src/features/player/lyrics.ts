import { useEffect, useState } from "react";
import type { Track } from "../library/model";
import { parseLrc, type LyricLine } from "./lyric-format";

export { locateLine, parseLrc, wordProgress } from "./lyric-format";
export type { LyricLine, LyricWord } from "./lyric-format";

/* 一首歌的歌词取一次就够，切回来别再打上游 */
const cache = new Map<string, LyricLine[]>();

export function useLyrics(track: Track): {
  lines: LyricLine[];
  loading: boolean;
  instrumental: boolean;
} {
  const [lines, setLines] = useState<LyricLine[]>(() => cache.get(track.id) ?? []);
  const [loading, setLoading] = useState(false);
  const [instrumental, setInstrumental] = useState(false);

  useEffect(() => {
    const hit = cache.get(track.id);
    if (hit) {
      setLines(hit);
      return;
    }
    setLines([]);
    setInstrumental(false);

    /*
     * 只有 "provider:nativeId" 的曲目才问得到歌词。
     * 演示数据（id 是 l1、r3 这种）没有对应接口，直接当无歌词。
     */
    const parts = track.id.split(":");
    if (parts.length !== 2) return;

    let alive = true;
    setLoading(true);
    window.aurora?.provider
      .call<{ lrc: string | null; translation: string | null; instrumental?: boolean }>(
        parts[0],
        "lyrics",
        [parts[1]],
      )
      .then((res) => {
        if (!alive) return;
        const parsed = res.ok && res.data?.lrc ? parseLrc(res.data.lrc, [res.data.translation]) : [];
        cache.set(track.id, parsed);
        setLines(parsed);
        setInstrumental(Boolean(res.ok && res.data?.instrumental));
      })
      .catch(() => {
        if (alive) setLines([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [track.id]);

  return { lines, loading, instrumental };
}
