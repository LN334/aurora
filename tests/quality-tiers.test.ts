import test from "node:test";
import assert from "node:assert/strict";
import { isQualityKey, qualityForFrom, tierKeys } from "../electron/quality.ts";

test("母带只有网易云有", () => {
  assert.ok(tierKeys("netease").includes("jymaster"));
  assert.ok(!tierKeys("qq").includes("jymaster"));
  assert.ok(!tierKeys("kugou").includes("jymaster"));
  assert.ok(!tierKeys("qishui").includes("jymaster"));
});

test("各平台按自己的选择取档位", () => {
  const s = { quality: "exhigh", qualityByProvider: { netease: "jymaster", qq: "lossless" } };
  assert.equal(qualityForFrom(s, "netease"), "jymaster");
  assert.equal(qualityForFrom(s, "qq"), "lossless");
  /* 没单独设过酷狗，就退回全局默认 */
  assert.equal(qualityForFrom(s, "kugou"), "exhigh");
});

test("平台自己的选择不合法时，先退回全局默认", () => {
  /* 汽水没有 sky；全局默认 lossless 汽水也有，于是给 lossless */
  assert.equal(qualityForFrom({ quality: "lossless", qualityByProvider: { qishui: "sky" } }, "qishui"), "lossless");
  /* 全局默认也是别家的档位（B 站没有母带），才落到 B 站默认档 */
  assert.equal(qualityForFrom({ quality: "jymaster", qualityByProvider: {} }, "bilibili"), "exhigh");
});

test("全局默认只在平台支持该档时生效", () => {
  assert.equal(qualityForFrom({ quality: "hires", qualityByProvider: {} }, "netease"), "hires");
  assert.equal(qualityForFrom({ quality: "high", qualityByProvider: {} }, "qishui"), "high");
});

test("未知档位不通过白名单", () => {
  assert.equal(isQualityKey("netease", "ultra"), false);
  assert.equal(isQualityKey("netease", 3), false);
  assert.equal(isQualityKey("qishui", "high"), true);
});
