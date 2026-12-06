/**
 * 搜索词历史。
 *
 * 只存词本身，不存结果：结果会过期，词不会。同一词大小写不同算一条，
 * 再搜一次只是把它提到最前。
 */

const KEY = "aurora.search.history";

/** 面板里最多列这么多条，再多就占满整屏了。 */
export const HISTORY_MAX = 12;

/** 纯函数：去掉首尾空白、忽略大小写去重、置顶、截断。 */
export function push(list: string[], q: string): string[] {
  const word = q.trim();
  if (!word) return list;
  const lower = word.toLowerCase();
  const rest = list.filter((x) => x.trim().toLowerCase() !== lower);
  return [word, ...rest].slice(0, HISTORY_MAX);
}

export function loadHistory(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return list.filter((x): x is string => typeof x === "string").slice(0, HISTORY_MAX);
  } catch {
    return [];
  }
}

export function saveHistory(list: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, HISTORY_MAX)));
  } catch {
    /* 存不下就算了，历史是锦上添花 */
  }
}

export function clearHistory(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* 同上 */
  }
}
