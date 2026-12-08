#!/usr/bin/env node
/**
 * 编译原生 SMTC 宿主（native/smtc/SmtcHelper.cs）。
 *
 * 只用系统自带的 .NET Framework 4.8 + csc 4.0.30319：产物约 7KB，
 * 不需要装 .NET 8 运行时，也不像 net8 那样拿不到 .NET Framework 的 WinRT 投影。
 * 引用程序集（referenceassemblies.net48）不提交进仓库，第一次构建时下载一次。
 */
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const NATIVE = path.join(ROOT, "native", "smtc");
const SOURCE = path.join(NATIVE, "SmtcHelper.cs");
const PUBLISH = path.join(NATIVE, "publish");
const BUILD = path.join(NATIVE, ".build");
const CSC = path.join(process.env.WINDIR || "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
const WINDOWS_RUNTIME = path.join(
  process.env.WINDIR || "C:\\Windows",
  "Microsoft.NET",
  "Framework64",
  "v4.0.30319",
  "System.Runtime.WindowsRuntime.dll",
);
const WINMETA = path.join(process.env.WINDIR || "C:\\Windows", "System32", "WinMetadata");
const NUPKG_VERSION = "1.0.3";
const NUPKG_URL =
  "https://api.nuget.org/v3-flatcontainer/microsoft.netframework.referenceassemblies.net48/" +
  NUPKG_VERSION +
  "/microsoft.netframework.referenceassemblies.net48." +
  NUPKG_VERSION +
  ".nupkg";

function fail(message) {
  console.error("[build:smtc] " + message);
  process.exit(1);
}

function findRefs() {
  const candidates = [
    path.join(NATIVE, ".refs", "build", ".NETFramework", "v4.8"),
    path.join(NATIVE, "net48", "refs", "build", ".NETFramework", "v4.8"),
    path.join(
      process.env.USERPROFILE || "",
      ".nuget",
      "packages",
      "microsoft.netframework.referenceassemblies.net48",
      NUPKG_VERSION,
      "build",
      ".NETFramework",
      "v4.8",
    ),
  ];
  return candidates.find((dir) => fs.existsSync(path.join(dir, "mscorlib.dll")));
}

/** 首次构建：下载 nupkg（优先走 HTTPS_PROXY，没配就试本地 7891 再直连）。 */
function downloadRefs() {
  const target = path.join(NATIVE, ".refs");
  const zip = path.join(NATIVE, ".build", "net48refs.zip");
  fs.mkdirSync(path.dirname(zip), { recursive: true });
  fs.mkdirSync(target, { recursive: true });
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy || "http://127.0.0.1:7891";
  const attempts = [
    ["-x", proxy],
    [],
  ];
  for (const extra of attempts) {
    try {
      execFileSync("curl.exe", ["-L", "--fail", "--max-time", "180", ...extra, "-o", zip, NUPKG_URL], {
        stdio: "inherit",
      });
      break;
    } catch (err) {
      console.warn("[build:smtc] 下载失败，换下一种方式：" + err.message);
    }
  }
  if (!fs.existsSync(zip)) fail("拿不到 net48 引用程序集，请检查网络或手动解压到 native/smtc/.refs");
  const unzipDir = path.join(BUILD, "refs-unzip");
  fs.rmSync(unzipDir, { recursive: true, force: true });
  fs.mkdirSync(unzipDir, { recursive: true });
  const tar = path.join(process.env.WINDIR || "C:\\Windows", "System32", "tar.exe");
  execFileSync(tar, ["-xf", zip, "-C", unzipDir], { stdio: "inherit" });
  fs.cpSync(path.join(unzipDir, "build"), path.join(target, "build"), { recursive: true });
}

function main() {
  if (!fs.existsSync(SOURCE)) fail("缺少 " + SOURCE);
  if (!fs.existsSync(CSC)) fail("找不到 csc：" + CSC + "（需要 .NET Framework 4.x）");

  let refs = findRefs();
  if (!refs) {
    console.log("[build:smtc] 首次构建，下载 .NET Framework 4.8 引用程序集…");
    downloadRefs();
    refs = findRefs();
  }
  if (!refs) fail("引用程序集解压后仍找不到 mscorlib.dll");

  fs.mkdirSync(PUBLISH, { recursive: true });
  fs.mkdirSync(BUILD, { recursive: true });

  const winmd = fs
    .readdirSync(WINMETA)
    .filter((name) => name.endsWith(".winmd"))
    .map((name) => "/r:" + JSON.stringify(path.join(WINMETA, name)));
  const rsp = path.join(BUILD, "winmd.rsp");
  fs.writeFileSync(rsp, winmd.join("\n") + "\n", "utf8");

  const args = [
    "/nologo",
    "/noconfig",
    "/nostdlib+",
    "/codepage:65001",
    "/platform:x64",
    "/target:exe",
    "/out:" + path.join(PUBLISH, "SmtcHelper.exe"),
    "/r:" + path.join(refs, "mscorlib.dll"),
    "/r:" + path.join(refs, "System.dll"),
    "/r:" + path.join(refs, "System.Core.dll"),
    "/r:" + path.join(refs, "System.Drawing.dll"),
    "/r:" + path.join(refs, "System.Windows.Forms.dll"),
    "/r:" + path.join(refs, "Facades", "System.Runtime.dll"),
    "/r:" + path.join(refs, "Facades", "System.Runtime.InteropServices.WindowsRuntime.dll"),
    "/r:" + WINDOWS_RUNTIME,
    "@" + rsp,
    SOURCE,
  ];

  console.log("[build:smtc] csc → " + path.join(PUBLISH, "SmtcHelper.exe"));
  execFileSync(CSC, args, { stdio: "inherit", cwd: ROOT });
  const exe = path.join(PUBLISH, "SmtcHelper.exe");
  const size = fs.statSync(exe).size;
  console.log("[build:smtc] 完成，" + size + " 字节");
}

main();
