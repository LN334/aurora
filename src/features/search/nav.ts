/**
 * 搜索面板的键盘移动。
 *
 * 结果行本身是 button，聚焦后回车就是原生 click——所以这里只负责把焦点挪到
 * 下一行/上一行，绕回由它算。焦点还不在任何一行时（index 为 -1），向下从
 * 第一行走、向上从最后一行走。
 */
export function step(index: number, delta: number, length: number): number {
  if (length <= 0) return -1;
  if (index < 0 || index >= length) return delta >= 0 ? 0 : length - 1;
  return (index + delta + length) % length;
}
