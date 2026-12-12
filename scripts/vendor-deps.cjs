#!/usr/bin/env node
/**
 * 确保 vendor/KuGouMusicApi 的运行时依赖就绪。
 *
 * 酷狗接口服务是个独立子项目，有自己的 package.json 与 lock，
 * 根目录的 npm install 不会碰它；但打包时 after-pack 要把它的
 * node_modules 整个复制进安装包，缺了酷狗服务就起不来。
 *
 * 这里做一次幂等补齐：已经装好就直接返回，没装才跑 npm ci --omit=dev。
 * 设 AURORA_SKIP_VENDOR=1 可跳过（CI 只做检查与构建，不打安装包，用不上）。
 */
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const DIR = path.join(ROOT, "vendor", "KuGouMusicApi");
const MARK = path.join(DIR, "node_modules", "express");

if (process.env.AURORA_SKIP_VENDOR === "1") process.exit(0);
if (!fs.existsSync(path.join(DIR, "package.json"))) {
  console.log("[vendor-deps] 没有 vendor/KuGouMusicApi，跳过");
  process.exit(0);
}
if (fs.existsSync(MARK)) {
  console.log("[vendor-deps] 酷狗依赖已就绪");
  process.exit(0);
}

console.log("[vendor-deps] 补齐酷狗接口服务的运行时依赖…");
const r = spawnSync("npm", ["ci", "--omit=dev", "--no-audit", "--no-fund"], {
  cwd: DIR,
  stdio: "inherit",
  shell: true,
});
if (r.status !== 0) {
  console.error("[vendor-deps] 安装失败，退出码 " + r.status);
  process.exit(r.status || 1);
}
console.log("[vendor-deps] 完成");
