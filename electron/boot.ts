/** 启动探针。打包版静默退出时，它是唯一能留痕的东西，所以必须最先加载。 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { app } from "electron";

const tmpFile = path.join(os.tmpdir(), "aurora-boot.log");

export function boot(msg: string): void {
  const line = new Date().toISOString() + " pid=" + process.pid + " " + msg + "\n";
  const targets = [tmpFile];
  try {
    targets.push(path.join(app.getPath("userData"), "boot-probe.log"));
  } catch {
    /* getPath 在极早期可能不可用 */
  }
  for (const file of targets) {
    try {
      fs.appendFileSync(file, line, "utf-8");
    } catch {
      /* 探针不许影响启动 */
    }
  }
}

boot("boot name=" + app.getName() + " packaged=" + app.isPackaged + " argv=" + process.argv.join(" "));
