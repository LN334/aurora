import test from "node:test";
import assert from "node:assert/strict";
import { isQualityKey, qualityForFrom, tierKeys, usableTiers } from "../electron/quality.ts";

test("网易云的母带档位不会出现在别家", () => {
  assert.ok(tierKeys("netease").includes("jymaster"));
  assert.ok(!tierKeys("qq").includes("jymaster"));
  assert.ok(!tierKeys("kugou").includes("jymaster"));
  assert.ok(!tierKeys("qishui").includes("jymaster"));
});

test("QQ 自己的母带档与网易云的不是同一个 key", () => {
  assert.ok(tierKeys("qq").includes("master"));
  assert.ok(tierKeys("qq").includes("hires"));
  assert.ok(!tierKeys("netease").includes("master"));
});

test("各平台按自己的选择取档位", () => {
  const s = { quality: "exhigh", qualityByProvider: { netease: "jymaster", qq: "master" } };
  assert.equal(qualityForFrom(s, "netease"), "jymaster");
  assert.equal(qualityForFrom(s, "qq"), "master");
  /* 没单独设过酷狗，就退回全局默认 */
  assert.equal(qualityForFrom(s, "kugou"), "exhigh");
});

test("平台自己的选择不合法时，先退回全局默认", () => {
  /* 汽水没有 sky；全局默认 lossless 汽水也有，于是给 lossless */
  assert.equal(qualityForFrom({ quality: "lossless", qualityByProvider: { qishui: "sky" } }, "qishui"), "lossless");
  /* 全局默认也是别家的档位（B 站没有母带），才落到 B 站默认档 */
  assert.equal(qualityForFrom({ quality: "jymaster", qualityByProvider: {} }, "bilibili"), "exhigh");
  /* QQ 的 master 不会落到酷狗 */
  assert.equal(qualityForFrom({ quality: "master", qualityByProvider: { kugou: "master" } }, "kugou"), "exhigh");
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

test("未登录留在基础档，不主动降级", () => {
  const keys = usableTiers("netease", { loggedIn: false, vipTier: 0 }).map((t) => t.key);
  assert.ok(keys.includes("standard"));
  assert.ok(keys.includes("higher"));
  assert.ok(keys.includes("exhigh"));
  assert.ok(!keys.includes("lossless"));
});

test("登录但非会员也没有无损", () => {
  const keys = usableTiers("netease", { loggedIn: true, vipTier: 0 }).map((t) => t.key);
  assert.ok(keys.includes("exhigh"));
  assert.ok(!keys.includes("lossless"));
});

test("会员到无损与 Hi-Res，但拿不到母带", () => {
  const keys = usableTiers("netease", { loggedIn: true, vipTier: 1 }).map((t) => t.key);
  assert.ok(keys.includes("lossless"));
  assert.ok(keys.includes("hires"));
  assert.ok(!keys.includes("jymaster"));
});

test("高级会员才出现母带", () => {
  assert.ok(usableTiers("netease", { loggedIn: true, vipTier: 2 }).some((t) => t.key === "jymaster"));
  assert.ok(usableTiers("qq", { loggedIn: true, vipTier: 2 }).some((t) => t.key === "master"));
  /* 酷狗没有母带，再高的权限也不该长出来 */
  assert.ok(!usableTiers("kugou", { loggedIn: true, vipTier: 2 }).some((t) => t.key === "master"));
});

test("会员状态不明时按非会员处理", () => {
  const keys = usableTiers("netease", { loggedIn: true, vipTier: null }).map((t) => t.key);
  assert.ok(keys.includes("exhigh"));
  assert.ok(!keys.includes("lossless"));
});
