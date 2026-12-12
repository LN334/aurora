import test from "node:test";
import assert from "node:assert/strict";
import { QUALITY_LABEL, isLocalQuality, qualityLabel } from "../src/features/player/quality.ts";

/*
 * 播放条与正在播放页共用 qualityLabel：两边以前各抄一张表，
 * 加了新档位只改一处，另一处就原样印英文键。
 */
test("各家上游的档位键都有中文文案", () => {
  for (const key of ["standard", "higher", "exhigh", "lossless", "hires", "jyeffect", "sky", "jymaster", "master", "high"]) {
    assert.notEqual(QUALITY_LABEL[key], undefined, key + " 缺文案");
    assert.equal(qualityLabel(key), QUALITY_LABEL[key]);
  }
});

/* provider 命中本机缓存时把 level 写成「缓存」，界面不能原样印这两个字。 */
test("缓存与本地都算本机文件，文案说清是本地缓存", () => {
  assert.equal(qualityLabel("缓存"), "本地缓存");
  assert.equal(isLocalQuality("缓存"), true);
  assert.equal(isLocalQuality("本地"), true);
  assert.equal(isLocalQuality("lossless"), false);
  assert.equal(isLocalQuality(null), false);
});

/* 上游新加的档位键没进表时原样显示，总比印个空串强。 */
test("表里没有的档位原样显示，空值给空串", () => {
  assert.equal(qualityLabel("dolby"), "dolby");
  assert.equal(qualityLabel(null), "");
  assert.equal(qualityLabel(""), "");
});
