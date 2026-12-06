import { useEffect, useState } from "react";
import type { Track } from "../library/model";

export type LyricWord = { t: number; text: string };
export type LyricLine = { t: number; text: string; words: LyricWord[] };

/* 一首歌的歌词取一次就够，切回来别再打上游 */
const cache = new Map<string, LyricLine[]>();

const LINE_TAG = /^\[(\d{1,2}):(\d{2}(?:\.\d{1,3})?)\](.*)$/;
const WORD_TAG = /<(\d{1,2}):(\d{2}(?:\.\d{1,3})?)>([^<]*)/g;

const toSec = (mm: string, ss: string) => Number(mm) * 60 + Number(ss);

/**
 * 解析增强 LRC：行首 [mm:ss.xx] 是行时间，句内的 <mm:ss.xx> 是逐字时间。
 *
 * 上游给了逐字版本（netease 的 yrc 在 client 里已经转成这个形状），
 * 所以当前行的高光能跟着字走，而不是按整句匀速推。
 */
export function parseLrc(raw: string): LyricLine[] {
  const out: LyricLine[] = [];
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const m = LINE_TAG.exec(line);
    if (!m) continue;
    const t = toSec(m[1], m[2]);
    const body = m[3];
    if (!body.trim()) continue;

    const words: LyricWord[] = [];
    WORD_TAG.lastIndex = 0;
    let w: RegExpExecArray | null;
    let consumed = 0;
    while ((w = WORD_TAG.exec(body))) {
      if (w.index > consumed) {
        const gap = body.slice(consumed, w.index);
        if (gap.trim()) words.push({ t, text: gap });
      }
      const text = w[3];
      if (text) words.push({ t: toSec(w[1], w[2]), text });
      consumed = w.index + w[0].length;
    }
    const rest = body.slice(consumed);
    if (rest.trim()) words.push({ t, text: rest });

    const text = (words.length > 0 ? words.map((x) => x.text) : [body]).join("").trim();
    if (!text) continue;
    out.push({
      t,
      text,
      words: words.length > 0 ? words : [{ t, text }],
    });
  }
  out.sort((a, b) => a.t - b.t);
  return out;
}

/** 当前行与行内进度。行尾优先取最后一个字的时间，逐字歌词才准。 */
export function locateLine(
  lines: LyricLine[],
  pos: number,
): { index: number; sweep: number } {
  if (lines.length === 0) return { index: -1, sweep: 0 };
  let index = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].t <= pos) index = i;
    else break;
  }
  if (index < 0) return { index: 0, sweep: 0 };
  const line = lines[index];
  const next = lines[index + 1]?.t;
  const lastWord = line.words[line.words.length - 1]?.t ?? line.t;
  const end = next ?? lastWord + 4;
  const sweep = Math.min(1, Math.max(0, (pos - line.t) / Math.max(0.6, end - line.t)));
  return { index, sweep };
}

export function useLyrics(track: Track): { lines: LyricLine[]; loading: boolean } {
  const [lines, setLines] = useState<LyricLine[]>(() => cache.get(track.id) ?? []);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const hit = cache.get(track.id);
    if (hit) {
      setLines(hit);
      return;
    }
    setLines([]);

    /*
     * 只有 "provider:nativeId" 的曲目才问得到歌词。
     * 演示数据（id 是 l1、r3 这种）没有对应接口，直接当无歌词。
     */
    const parts = track.id.split(":");
    if (parts.length !== 2) return;

    let alive = true;
    setLoading(true);
    window.aurora?.provider
      .call<{ lrc: string | null; translation: string | null }>(parts[0], "lyrics", [parts[1]])
      .then((res) => {
        if (!alive) return;
        const parsed = res.ok && res.data?.lrc ? parseLrc(res.data.lrc) : [];
        cache.set(track.id, parsed);
        setLines(parsed);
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

  return { lines, loading };
}
