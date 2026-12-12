/** 一个字：起点、终点、文本。行级来源会在下面被合成成这个形状。 */
export type LyricWord = { t: number; end: number; text: string };
export type LyricLine = {
  t: number;
  end: number;
  text: string;
  words: LyricWord[];
  /** 同时间戳的译文；对不上就是 null，不猜。 */
  trans: string | null;
};

const LINE_TAG = /^\[(\d{1,2}):(\d{2}(?:\.\d{1,3})?)\](.*)$/;
const WORD_TAG = /<(\d{1,2}):(\d{2}(?:\.\d{1,3})?)>([^<]*)/g;

const toSec = (mm: string, ss: string) => Number(mm) * 60 + Number(ss);
const clamp = (value: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, value));

/* 中日韩与假名、谚文：这些要按字切，西文按词切 */
const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/;
const PUNCT = /^[\s，。！？、；：”“''（）《》〈〉…—,.!?;:'"()\[\]{}<>/\\|~\-_+*=@#$%^&]+$/;

const SEGMENTER =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter("zh", { granularity: "grapheme" })
    : null;

/** 按字形切：emoji、组合音标不会被拆成半个。 */
function graphemes(text: string): string[] {
  if (SEGMENTER) return Array.from(SEGMENTER.segment(text), (item) => item.segment);
  return Array.from(text);
}

/**
 * 分词并给每块一个权重。
 *
 * 中文一个字一拍，西文按长度加价（"hello" 比 "hi" 更占时间），标点几乎不占
 * ——行级 LRC 没有逐字信息，只能靠这个把一句话的时间铺开，铺得均匀人才不会
 * 觉得高光忽快忽慢。
 */
function splitTokens(text: string): string[] {
  const out: string[] = [];
  for (const chunk of text.split(/(\s+)/)) {
    if (!chunk) continue;
    if (!chunk.trim()) {
      out.push(chunk);
      continue;
    }
    if (!CJK.test(chunk)) {
      out.push(chunk);
      continue;
    }
    let buf = "";
    for (const g of graphemes(chunk)) {
      if (CJK.test(g) || PUNCT.test(g)) {
        if (buf) {
          out.push(buf);
          buf = "";
        }
        out.push(g);
      } else {
        buf += g;
      }
    }
    if (buf) out.push(buf);
  }
  return out;
}

function weightOf(token: string): number {
  if (!token.trim()) return 0;
  if (PUNCT.test(token)) return 0.12;
  if (CJK.test(token)) return 1;
  return 1 + token.length * 0.15;
}

/** 把一行文字按权重铺满 [start, end)。 */
function timeWords(text: string, start: number, end: number): LyricWord[] {
  const tokens = splitTokens(text);
  const active = Math.max(0.3, end - start) * 0.9;
  const total = tokens.reduce((sum, token) => sum + weightOf(token), 0) || 1;
  let cursor = start;
  return tokens.map((token) => {
    const dur = (weightOf(token) / total) * active;
    const word = { t: cursor, end: cursor + dur, text: token };
    cursor += dur;
    return word;
  });
}

/**
 * 行尾估算。
 *
 * 直接用下一行起点当行尾会让长间奏里上一句擦得极慢（像是卡住了）；按字数估
 * 一个「读完这句需要多久」的上限，超出部分让位给间奏。
 */
function estimateEnd(text: string, start: number, next: number | undefined): number {
  const span = next !== undefined ? next - start : 5;
  const reading = graphemes(text).length * 0.4;
  if (span > reading + 2 && span > 5) return start + Math.min(span, reading + 2);
  return start + Math.max(0.4, span);
}

/**
 * 解析增强 LRC：行首 [mm:ss.xx] 是行时间，句内的 <mm:ss.xx> 是逐字时间。
 *
 * 上游给逐字（网易云 yrc、酷狗 KRC、汽水 KRC 都在主进程转成这个形状）就保留
 * 逐字；只给行级就按权重合成一份，让两种来源在渲染层长得一样。
 *
 * 译文按「毫秒整数」当键挂在主行上：两份文档的时间戳写法可能不同（[00:03.10]
 * 与 [0:03.100]），归一化到毫秒就不会错位；对不上的行宁可没有译文，也不按顺序
 * 硬配——配错一行，整首歌词的翻译都会串行。
 */
export function parseLrc(raw: string, extras: (string | null | undefined)[] = []): LyricLine[] {
  const rows: { t: number; text: string; words: LyricWord[] }[] = [];
  const seen = new Set<number>();
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const m = LINE_TAG.exec(line);
    if (!m) continue;
    const t = toSec(m[1], m[2]);
    const key = timeKey(t);
    if (seen.has(key)) continue;
    const body = m[3];
    if (!body.trim()) continue;

    const words: LyricWord[] = [];
    WORD_TAG.lastIndex = 0;
    let w: RegExpExecArray | null;
    let consumed = 0;
    while ((w = WORD_TAG.exec(body))) {
      if (w.index > consumed) {
        const gap = body.slice(consumed, w.index);
        if (gap.trim()) words.push({ t, end: t, text: gap });
      }
      const text = w[3];
      if (text) words.push({ t: toSec(w[1], w[2]), end: t, text });
      consumed = w.index + w[0].length;
    }
    const rest = body.slice(consumed);
    if (rest.trim()) words.push({ t, end: t, text: rest });

    const text = (words.length > 0 ? words.map((x) => x.text) : [body]).join("").trim();
    if (!text) continue;
    seen.add(key);
    rows.push({ t, text, words });
  }
  rows.sort((a, b) => a.t - b.t);

  const trans = translationMap(extras);

  return rows.map((row, index) => {
    const end = estimateEnd(row.text, row.t, rows[index + 1]?.t);
    const provided = row.words.filter((word) => word.text.trim());
    const words =
      provided.length >= 2
        ? provided.map((word, i) => ({
            text: word.text,
            t: word.t,
            end: i + 1 < provided.length ? Math.max(word.t + 0.04, provided[i + 1].t) : end,
          }))
        : timeWords(row.text, row.t, end);

    /* 逐字起点可能越过估算的行尾（长句灌进短行），把行尾撑到末字之后 */
    const last = words[words.length - 1];
    return {
      t: row.t,
      end: last ? Math.max(end, last.t + 0.3) : end,
      text: row.text,
      words,
      trans: trans.get(timeKey(row.t)) ?? null,
    };
  });
}

/** 归一化到毫秒整数：时间戳写法不同（0:3.1 / 00:03.100）也能对上。 */
function timeKey(sec: number): number {
  return Math.round(sec * 1000);
}

/**
 * 把若干份扩展歌词（译文、音译）按时间键收敛成一张表。
 *
 * 只认时间戳，不认行号；同一时间戳出现多次时取第一份非空文本——宁可少一句，
 * 也不让某一句的译文顶到下一句上去。
 */
function translationMap(extras: (string | null | undefined)[]): Map<number, string> {
  const out = new Map<number, string>();
  for (const extra of extras) {
    if (!extra) continue;
    for (const rawLine of extra.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const m = LINE_TAG.exec(line);
      if (!m) continue;
      const text = m[3].replace(/<\d+:\d+(?:\.\d+)?>/g, "").trim();
      if (!text) continue;
      const key = timeKey(toSec(m[1], m[2]));
      if (!out.has(key)) out.set(key, text);
    }
  }
  return out;
}

/**
 * 行命中容差。
 *
 * seek 之后音频位置常落在目标时间之前一点（浏览器把 currentTime 对齐到解码
 * 帧，元数据时长与实际时长也差几毫秒），差这一点就会判成上一句——点哪句亮上
 * 一句，整叠也跟着停错一行。80ms 是「听不出来、但足够覆盖一次 seek」的量。
 */
const HIT_EPS = 0.08;

/** 单字点亮进度：已唱 1，未唱 0，正在唱按字内比例。 */
export function wordProgress(word: LyricWord, pos: number): number {
  if (pos <= word.t) return 0;
  if (pos >= word.end) return 1;
  return (pos - word.t) / Math.max(0.05, word.end - word.t);
}

/**
 * 当前行与行内进度。
 *
 * sweep 不是按时间线性推的，而是按「已唱完的字权重」算：逐字歌词的字长不等，
 * 按时间推会让整行擦亮在一句话的尾巴上突然加速。
 */
export function locateLine(
  lines: LyricLine[],
  pos: number,
): { index: number; sweep: number } {
  if (lines.length === 0) return { index: -1, sweep: 0 };
  let index = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].t <= pos + HIT_EPS) index = i;
    else break;
  }
  if (index < 0) return { index: 0, sweep: 0 };
  const line = lines[index];
  const total = line.words.reduce((sum, word) => sum + Math.max(0.05, word.end - word.t), 0) || 1;
  let done = 0;
  for (const word of line.words) {
    const dur = Math.max(0.05, word.end - word.t);
    if (pos <= word.t) break;
    if (pos >= word.end) {
      done += dur;
      continue;
    }
    done += dur * ((pos - word.t) / dur);
    break;
  }
  return { index, sweep: clamp(done / total) };
}
