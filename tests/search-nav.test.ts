import assert from "node:assert/strict";
import { test } from "node:test";
import { step } from "../src/features/search/nav.ts";

/** 搜索结果上下键：从第一行往上绕到最后一行，没有焦点时按方向落到两端。 */

test("向下逐行移动", () => {
  assert.equal(step(0, 1, 5), 1);
  assert.equal(step(3, 1, 5), 4);
});

test("末行向下绕回首行", () => {
  assert.equal(step(4, 1, 5), 0);
});

test("首行向上绕到末行", () => {
  assert.equal(step(0, -1, 5), 4);
});

test("没有焦点时按方向落到两端", () => {
  assert.equal(step(-1, 1, 4), 0);
  assert.equal(step(-1, -1, 4), 3);
});

test("空列表返回 -1", () => {
  assert.equal(step(0, 1, 0), -1);
  assert.equal(step(-1, -1, 0), -1);
});

test("越界索引回到有效范围", () => {
  assert.equal(step(9, 1, 4), 0);
  assert.equal(step(9, -1, 4), 3);
});
