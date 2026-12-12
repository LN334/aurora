import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  DEFAULT_WINDOW_STATE,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  clampWindowState,
  loadWindowState,
  saveWindowState,
} from "../electron/window-state.ts";

/*
 * 窗口记忆做错的两个方向都很难受：记不住等于没做；记错了窗口直接开在看不见的地方。
 * 下面按「拔掉副屏」「尺寸被写成 0」「文件被写坏」三种真实情况验一遍。
 */

const MAIN_SCREEN = { x: 0, y: 0, width: 1920, height: 1040 };

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "aurora-win-state-"));
}

test("没写过记忆时用默认尺寸，居中交给系统", () => {
  const state = loadWindowState(tempDir(), [MAIN_SCREEN]);
  assert.deepEqual(state, DEFAULT_WINDOW_STATE);
});

test("坐标还落在屏幕上就原样记住", () => {
  const state = clampWindowState({ width: 1180, height: 760, x: 120, y: 90, maximized: true }, [MAIN_SCREEN]);
  assert.deepEqual(state, { width: 1180, height: 760, x: 120, y: 90, maximized: true });
});

test("拔掉副屏后旧坐标作废，尺寸仍然保留", () => {
  /* 这是从 -1280x 的副屏拖过去的那一版 */
  const state = clampWindowState({ width: 1100, height: 700, x: -2400, y: 200, maximized: false }, [MAIN_SCREEN]);
  assert.deepEqual(state, { width: 1100, height: 700, maximized: false });
});

test("只剩一条缝在屏幕上也算看不见", () => {
  const state = clampWindowState({ width: 1100, height: 700, x: -1050, y: 0, maximized: false }, [MAIN_SCREEN]);
  assert.equal(state.x, undefined);
});

test("尺寸越界或不是数字时夹回可用范围", () => {
  assert.deepEqual(clampWindowState({ width: 0, height: -5, maximized: false }, [MAIN_SCREEN]), {
    width: MIN_WINDOW_WIDTH,
    height: MIN_WINDOW_HEIGHT,
    maximized: false,
  });
  assert.equal(clampWindowState({ width: "big", height: null }, [MAIN_SCREEN]).width, DEFAULT_WINDOW_STATE.width);
});

test("文件写坏了也不能让启动失败", () => {
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, "window-state.json"), "{ 这不是 json", "utf-8");
  assert.deepEqual(loadWindowState(dir, [MAIN_SCREEN]), DEFAULT_WINDOW_STATE);
});

test("存一次再读回来是同一份", () => {
  const dir = tempDir();
  const state = { width: 1024, height: 700, x: 80, y: 60, maximized: false };
  saveWindowState(dir, state);
  assert.deepEqual(loadWindowState(dir, [MAIN_SCREEN]), state);
});
