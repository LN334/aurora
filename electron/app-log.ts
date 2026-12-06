/** 运行日志。出问题时用户能把这一个文件发出来，所以只写一条时间线，不写堆栈噪音。 */
import fs from "node:fs";
import path from "node:path";

let file: string | null = null;
let dir: string | null = null;
let usable = false;
const MAX_BYTES = 4 * 1024 * 1024;

function oneLine(text: string): string {
  return String(text).replace(/\r?\n/g, " ⏎ ").slice(0, 2000);
}

/** 打开（并滚动）日志文件。启动最早调用一次。 */
export function openAppLog(logDir: string, meta: Record<string, string | number | boolean>): void {
  try {
    fs.mkdirSync(logDir, { recursive: true });
    dir = logDir;
    file = path.join(logDir, "aurora.log");
    const previous = file + ".1";
    try {
      if (fs.existsSync(file)) {
        fs.rmSync(previous, { force: true });
        fs.renameSync(file, previous);
      }
    } catch {
      /* 滚不动就接着写，日志不该影响启动 */
    }
    fs.writeFileSync(file, "", "utf-8");
    usable = true;
    logLine("app", "log start");
    for (const [key, value] of Object.entries(meta)) logLine("app", key + "=" + String(value));
  } catch {
    usable = false;
  }
}

export function logLine(scope: string, message: string): void {
  const line = new Date().toISOString() + "  [" + scope + "] " + oneLine(message) + "\n";
  const target = file;
  if (!usable || !target) {
    if (process.env.AURORA_LOG_STDOUT === "1") process.stdout.write(line);
    return;
  }
  try {
    if (fs.statSync(target).size > MAX_BYTES) {
      fs.rmSync(target + ".1", { force: true });
      fs.renameSync(target, target + ".1");
      fs.writeFileSync(target, "", "utf-8");
    }
  } catch {
    /* 大小检查失败就照写 */
  }
  try {
    fs.appendFileSync(target, line, "utf-8");
  } catch {
    /* ignore */
  }
}

export function logDirectory(): string | null {
  return dir;
}

export function currentLogPath(): string | null {
  return file;
}

/** 主进程的未捕获错误也要留痕，否则用户只能说「打不开」。 */
export function installProcessLogging(): void {
  process.on("uncaughtException", (error) => {
    logLine("crash", (error && error.stack) || String(error));
  });
  process.on("unhandledRejection", (reason) => {
    logLine("reject", reason instanceof Error ? reason.stack || reason.message : String(reason));
  });
}
