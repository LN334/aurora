import test from "node:test";
import assert from "node:assert/strict";
import { createWarmCache } from "../src/features/player/warm.ts";

/*
 * 播放地址只留一份、只用一次、只认一小段时间。
 * 这三条任意一条写错，连播时要么拿过期地址干等，要么把上一首的地址塞给下一首。
 */
function fakeClock() {
  let t = 1_000;
  return {
    now: () => t,
    advance: (ms: number) => {
      t += ms;
    },
  };
}

test("刚预取的地址能取到，取过一次就没了", () => {
  const clock = fakeClock();
  const warm = createWarmCache<string>(20_000, clock.now);
  warm.put("a", "https://cdn/a.mp3");
  assert.equal(warm.take("a"), "https://cdn/a.mp3");
  assert.equal(warm.take("a"), null);
});

test("曲目对不上就不动上一条，也不返回别人的地址", () => {
  const clock = fakeClock();
  const warm = createWarmCache<string>(20_000, clock.now);
  warm.put("a", "https://cdn/a.mp3");
  assert.equal(warm.take("b"), null);
  assert.equal(warm.take("a"), "https://cdn/a.mp3", "不匹配的那次不该把条目吃掉");
});

test("过期地址丢掉，逼调用方重新问", () => {
  const clock = fakeClock();
  const warm = createWarmCache<string>(20_000, clock.now);
  warm.put("a", "https://cdn/a.mp3");
  clock.advance(20_001);
  assert.equal(warm.take("a"), null);
});

test("重复预取以最新一份为准；clear 之后什么都不剩", () => {
  const clock = fakeClock();
  const warm = createWarmCache<string>(20_000, clock.now);
  warm.put("a", "old");
  warm.put("a", "new");
  assert.equal(warm.take("a"), "new");
  warm.put("a", "x");
  warm.clear();
  assert.equal(warm.take("a"), null);
});
