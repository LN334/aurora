import assert from "node:assert/strict";
import { test } from "node:test";
import { HISTORY_MAX, push } from "../src/features/search/history.ts";

/** 搜索历史：同一词只留一条、最近的排最前、空词不占位。 */

test("新词排到最前", () => {
  assert.deepEqual(push(["晴天", "夜曲"], "稻香"), ["稻香", "晴天", "夜曲"]);
});

test("重复词提到最前而不是多留一条", () => {
  assert.deepEqual(push(["晴天", "夜曲"], "夜曲"), ["夜曲", "晴天"]);
});

test("大小写与首尾空白算同一个词", () => {
  assert.deepEqual(push(["Jay Chou", "夜曲"], "  jay chou "), ["jay chou", "夜曲"]);
});

test("空词不入历史", () => {
  const list = ["晴天"];
  assert.deepEqual(push(list, "   "), list);
  assert.deepEqual(push(list, ""), list);
});

test("超过上限只留最近的", () => {
  let list: string[] = [];
  for (let i = 0; i < HISTORY_MAX + 5; i++) list = push(list, "词" + i);
  assert.equal(list.length, HISTORY_MAX);
  assert.equal(list[0], "词" + (HISTORY_MAX + 4));
  assert.equal(list[HISTORY_MAX - 1], "词" + 5);
});
