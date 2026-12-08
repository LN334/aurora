import test from "node:test";
import assert from "node:assert/strict";
import { krcToEnhancedLrc, neutralize } from "../electron/pure/enhanced-lrc.ts";
import { locateLine, parseLrc, wordProgress } from "../src/features/player/lyric-format.ts";

test("KRC 的字偏移按行头相加，不是绝对时间", () => {
  const out = krcToEnhancedLrc("[1000,3000]<0,500,0>你<500,600,0>好");
  assert.equal(out, "[00:01.000]你<00:01.500>好");
});

test("没有逐字标签的 KRC 行降级成普通 LRC", () => {
  const out = krcToEnhancedLrc("[2000,3000]纯行级");
  assert.equal(out, "[00:02.000]纯行级");
});

test("歌词里的尖括号与方括号换成全角，免得被读成时间标签", () => {
  assert.equal(neutralize("a<b>c[d]"), "a＜b＞c［d］");
});

test("行级 LRC 也合成逐字，每字都有终点", () => {
  const lines = parseLrc("[00:01.00]你好世界\n[00:05.00]再见");
  assert.equal(lines.length, 2);
  const first = lines[0];
  assert.equal(first.words.length, 4);
  assert.ok(first.words[0].t <= 1.01);
  for (const word of first.words) assert.ok(word.end > word.t);
  /* 末字不能越过行尾 */
  assert.ok(first.words[3].end <= first.end + 0.01);
});

test("行内进度按字推进，不是按时间线性", () => {
  const lines = parseLrc("[00:01.00]你好世界\n[00:05.00]再见");
  const { index, sweep } = locateLine(lines, 3.0);
  assert.equal(index, 0);
  assert.ok(sweep > 0.45 && sweep < 0.65, "sweep=" + sweep);
});

test("单字进度落在字内比例上", () => {
  const lines = parseLrc("[00:01.00]你好世界\n[00:05.00]再见");
  const word = lines[0].words[0];
  const mid = (word.t + word.end) / 2;
  assert.ok(wordProgress(word, mid) > 0.45 && wordProgress(word, mid) < 0.55);
  assert.equal(wordProgress(word, word.t - 1), 0);
  assert.equal(wordProgress(word, word.end + 1), 1);
});
