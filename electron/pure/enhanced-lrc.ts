/**
 * 逐字歌词源 → 增强 LRC 的公共转换。
 *
 * 上游三家的逐字都是「行头 [开始,时长] + 逐字标签」，但字标签的坐标系不同：
 * 网易云 yrc 的字时间是**绝对毫秒**，酷狗与汽水的 KRC 是**相对行头的偏移**
 * （社区实现与 LDDC 的 krc 解析一致：`wordStart = lineStart + offset`）。
 * 两边各自换算完，统一落成增强 LRC（`[mm:ss.SSS]首字<mm:ss.SSS>次字…`），
 * 渲染层只认这一种格式，不必知道歌词来自哪家。
 *
 * 纯函数，没有网络与文件依赖：转错的代价只是这一句降级成行级。
 */

/** 毫秒 → `mm:ss.SSS`。超过一小时的歌不常见，分钟位按需增长。 */
export function stamp(ms: number): string {
  const total = Math.max(0, Math.round(ms));
  const minutes = Math.floor(total / 60_000);
  const seconds = Math.floor((total % 60_000) / 1000);
  const fraction = total % 1000;
  return (
    String(minutes).padStart(2, "0") +
    ":" +
    String(seconds).padStart(2, "0") +
    "." +
    String(fraction).padStart(3, "0")
  );
}

/**
 * 尖括号与方括号是解析器的语法，字面上出现会把它读成时间标签。
 * 歌词里真出现 `<` 的只有颜文字，换成等宽的全角字符，读起来一样。
 */
export function neutralize(text: string): string {
  return text.replace(/[<>\[\]]/g, (char) =>
    char === "<" ? "＜" : char === ">" ? "＞" : char === "[" ? "［" : "］"
  );
}

/** KRC 的一行：`[行开始,行时长]逐字段…`。 */
const KRC_LINE = /^\[(\d+),(\d+)\](.*)$/;
/** KRC 的一个字：`<相对偏移,时长,保留位>文本`。 */
const KRC_WORD = /<(\d+),(\d+),-?\d+>([^<]*)/g;

/**
 * KRC 明文 → 增强 LRC。
 *
 * 逐字标签偶尔出现在行首之外的位置（比如行前导空白），按「标签 + 到下一个标签
 * 之前的文本」收；没有逐字标签的行降级成普通 LRC 行——逐字是加分项，缺了不该
 * 让整句消失。空文本、credits、`[language:…]` 之类非歌词行直接丢掉。
 */
export function krcToEnhancedLrc(krc: string): string {
  if (!krc) return "";
  const out: string[] = [];

  for (const rawLine of krc.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const head = KRC_LINE.exec(line);
    if (!head) continue;

    const lineStart = Number(head[1]);
    const body = head[3] ?? "";

    const words: Array<{ start: number; text: string }> = [];
    let lead = "";
    let scanned = false;
    KRC_WORD.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = KRC_WORD.exec(body)) !== null) {
      if (!scanned) {
        scanned = true;
        lead = neutralize(body.slice(0, match.index));
      }
      const text = neutralize(match[3] ?? "");
      if (!text) continue;
      words.push({ start: lineStart + Number(match[1]), text });
    }

    if (words.length === 0) {
      const plain = neutralize(body.replace(KRC_WORD, "")).trim();
      if (plain) out.push("[" + stamp(lineStart) + "]" + plain);
      continue;
    }
    if (lead) words[0].text = lead + words[0].text;

    /* 第一个字回到行时间：标签偶尔与行头差几毫秒，不该另起一行。 */
    words[0].start = Math.min(words[0].start, lineStart);
    const rendered = words
      .map((word, index) => (index === 0 ? word.text : "<" + stamp(word.start) + ">" + word.text))
      .join("");
    if (rendered.trim()) out.push("[" + stamp(lineStart) + "]" + rendered);
  }

  return out.join("\n");
}
