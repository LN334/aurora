#!/usr/bin/env node
/**
 * 从 CHANGELOG.md 里取出指定版本的段落，写到标准输出。
 *
 * 发布流程用它生成 GitHub Release 的正文，保证 Release 与
 * CHANGELOG 是同一份内容，不用手抄。
 *
 * 用法：node scripts/changelog-section.cjs 0.17.0
 */
const fs = require("node:fs");
const path = require("node:path");

const version = String(process.argv[2] || "").trim().replace(/^v/, "");
if (!version) {
  console.error("用法: node scripts/changelog-section.cjs <版本号>");
  process.exit(1);
}

const file = path.join(__dirname, "..", "CHANGELOG.md");
const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
const escaped = version.replace(/\./g, "\\.");
const head = new RegExp("^##\\s+" + escaped + "(\\s|$)");

const start = lines.findIndex((line) => head.test(line));
if (start < 0) {
  console.error("CHANGELOG.md 里没有 " + version + " 的段落");
  process.exit(2);
}

let end = lines.length;
for (let i = start + 1; i < lines.length; i += 1) {
  if (/^##\s/.test(lines[i])) {
    end = i;
    break;
  }
}

process.stdout.write(lines.slice(start + 1, end).join("\n").trim() + "\n");
