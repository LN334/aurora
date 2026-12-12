import { powerSaveBlocker } from "electron";
import { logLine } from "./app-log";
import { loadSettings } from "./settings";

/**
 * 播放时的系统休眠闸门。
 *
 * 用 prevent-app-suspension：它拦的是「系统因闲置而挂起」，息屏与屏幕保护仍按
 * 用户自己的电源计划走。音乐播放器要的是「别在放歌的时候睡着」，不是替用户
 * 改显示设置——后台播放器把屏幕一直点亮是更糟的事。
 *
 * 只在真正播放时握住、暂停就放开：否则一个开着就不放的播放器会把笔记本电池
 * 耗干，那比睡过去更严重。系统在休眠/唤醒时会自行清掉 blocker，所以每次判断
 * 都先问 isStarted，不信手里的 id。
 */
let blockerId: number | null = null;
let lastPlaying = false;

function holding(): boolean {
  return blockerId !== null && powerSaveBlocker.isStarted(blockerId);
}

function sync(): void {
  const wanted = lastPlaying && loadSettings().preventSleepWhilePlaying;
  if (wanted && !holding()) {
    blockerId = powerSaveBlocker.start("prevent-app-suspension");
    logLine("power", "开始阻止系统因闲置挂起");
    return;
  }
  if (!wanted) {
    if (holding() && blockerId !== null) powerSaveBlocker.stop(blockerId);
    if (blockerId !== null) logLine("power", "放开系统挂起");
    blockerId = null;
  }
}

/** 渲染层每次报播放状态都过这里；暂停、退出、关掉设置都会放开。 */
export function syncPowerBlocker(playing: boolean): void {
  lastPlaying = playing;
  sync();
}

/** 设置里改了开关但播放状态没变：按记下的状态重算一次。 */
export function refreshPowerBlocker(): void {
  sync();
}

/** 退出前释放，别留下没人管的 blocker。 */
export function releasePowerBlocker(): void {
  lastPlaying = false;
  sync();
}
