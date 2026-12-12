/*
 * electron-builder 的 extraResources 会跳过 node_modules（它把默认忽略规则也套在了
 * extraResources 上），酷狗的接口服务是个独立 Node 进程，缺了依赖就起不来，
 * 所以在这个钩子里手工补一次。
 */
const fs = require("node:fs");
const path = require("node:path");

module.exports = async function afterPack(context) {
  const src = path.join(context.packager.projectDir, "vendor", "KuGouMusicApi", "node_modules");
  const dest = path.join(context.appOutDir, "resources", "KuGouMusicApi", "node_modules");
  if (!fs.existsSync(src)) {
    throw new Error(
      "[after-pack] 找不到 vendor/KuGouMusicApi/node_modules，安装包会缺酷狗接口服务的依赖；先跑 npm run vendor:deps",
    );
  }
  fs.cpSync(src, dest, { recursive: true, force: true });
  const count = fs.readdirSync(dest).length;
  console.log("[after-pack] 酷狗依赖已补齐：" + count + " 个包");
};
