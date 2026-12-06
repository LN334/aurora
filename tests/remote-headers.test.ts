import assert from "node:assert/strict";
import { test } from "node:test";
import { BILIBILI_UA, upstreamHeaders } from "../electron/pure/remote-headers.ts";

/**
 * 代理补头规则。B 站缺 Referer 就 403（实测只带 UA 也 403），所以这两件必须
 * 一起出现；其余上游不得被加上 Referer。
 */

const url = (value: string) => new URL(value);

test("B 站音频域名带上 UA 与 Referer", () => {
  const headers = upstreamHeaders(url("https://cn-sdjn-cm-02-02.bilivideo.com/upgcxcode/a.m4s?upsig=x"));
  assert.equal(headers["user-agent"], BILIBILI_UA);
  assert.equal(headers.referer, "https://www.bilibili.com/");
});

test("封面域名 hdslb 也带上", () => {
  const headers = upstreamHeaders(url("https://i0.hdslb.com/bfs/archive/a.jpg"));
  assert.equal(headers.referer, "https://www.bilibili.com/");
});

test("没见过的 CDN 靠 upsig 认出", () => {
  const headers = upstreamHeaders(url("https://some-future-cdn.example.com/a.m4s?upsig=abc"));
  assert.equal(headers["user-agent"], BILIBILI_UA);
});

test("没见过的 CDN 靠 uparams 认出", () => {
  const headers = upstreamHeaders(url("https://x.example.com/a.m4s?uparams=deadbeef"));
  assert.equal(headers.referer, "https://www.bilibili.com/");
});

test("其它上游一个头都不加", () => {
  assert.deepEqual(upstreamHeaders(url("https://m701.music.126.net/a.mp3")), {});
  assert.deepEqual(upstreamHeaders(url("https://isure.stream.qqmusic.qq.com/a.m4a")), {});
  assert.deepEqual(upstreamHeaders(url("https://f1.kugou.com/a.mp3")), {});
});

test("域名后缀要整段匹配，别把 evilbilibili.com 认成 B 站", () => {
  assert.deepEqual(upstreamHeaders(url("https://evilbilibili.com/a.m4s")), {});
});
