<p align="center">
  <img src="build/icon.png" width="104" height="104" alt="Aurora" />
</p>

<h1 align="center">Aurora · 极光</h1>

<p align="center">五家平台的账号加本机文件夹，拼成一个曲库；同一首歌只占一行。</p>

<p align="center">
  <a href="https://github.com/LN334/aurora/releases/latest"><img alt="版本" src="https://img.shields.io/github/v/release/LN334/aurora?label=%E7%89%88%E6%9C%AC&color=36aef3" /></a>
  <img alt="平台" src="https://img.shields.io/badge/%E5%B9%B3%E5%8F%B0-Windows%2010%20%2F%2011-2ad9c8" />
  <a href="LICENSE"><img alt="许可" src="https://img.shields.io/github/license/LN334/aurora?label=%E8%AE%B8%E5%8F%AF&color=8f5cf0" /></a>
  <a href="https://github.com/LN334/aurora/releases"><img alt="下载" src="https://img.shields.io/github/downloads/LN334/aurora/total?label=%E4%B8%8B%E8%BD%BD&color=d9524e" /></a>
</p>

<p align="center">
  <a href="README.en.md">English</a> ·
  <a href="https://github.com/LN334/aurora/releases/latest">下载</a> ·
  <a href="CHANGELOG.md">更新日志</a> ·
  <a href="docs/introduction.md">项目介绍</a> ·
  <a href="https://github.com/LN334/aurora/issues">问题反馈</a>
</p>

---

## 简介

Aurora 是一个给 Windows 写的桌面音乐播放器。它自己不带曲库：曲库来自你的账号和电脑里的文件夹，它负责把这几摊东西摆成一份能用的列表——同一首歌在几家都有也只占一行，点播放时按你排的音源顺序挑一个能放的。

网易云、QQ 音乐、酷狗、汽水和本机文件夹都在里面。B 站没有单独入口，视频可以直接当歌听，取的是里面的音频轨。

界面是一整块玻璃：壁纸在底下，内容浮在上面，颜色跟着当前封面走。窗口有关掉只收托盘的习惯，也有全屏歌词、桌面歌词、一起听和 Wallpaper Engine 动态背景。

> 项目仍在实验阶段，只是个人作品，不是成熟产品；界面与功能随时会改，别拿它存唯一的音乐库。

## 下载

到 [Releases](https://github.com/LN334/aurora/releases/latest) 下 `Aurora-x.y.z-Setup.exe`。装进当前用户目录，不要管理员权限。

安装包没有代码签名，Windows SmartScreen 会拦一次：点「更多信息」，再点「仍要运行」。

系统要求 Windows 10 / 11，64 位。

## 它会什么

**曲库** — 五个在线平台加本机文件夹，搜索、歌单、专辑、艺人收在同一处。不登录也能搜能播免费歌，登录后才有每日推荐、红心、收藏、关注。同一首歌只占一行，行上标出哪几家能放；收藏的专辑与关注的艺人按名字合并，平台标识统一成「色点 + 简称」。本机音乐按文件夹扫，读标签、内嵌封面和同目录的 `.lrc`。

**播放** — 同一首歌几家都有时，按你排的音源顺序挑第一个能放的，本机排最后。音质按平台设档，换档从下一首起生效。在线歌可以存到本地，听过的自动留一份（默认 2 GB，可改可关）。音源地址会过期，播放前和出错时自动重取，接回原来的位置。

**漫游** — 放完一首自动接下一首，不报总数、不分页，就是一直有下一首；去听歌单或专辑就退出。

**一起听** — 同一个 WiFi 开个房间，别人用邀请链接进来，也可以照「地址 + 房间码」手填，房间能再加一道密码。跨网络点「开公网」，用 Cloudflare 快速隧道把房间挂到 `wss://` 上，不用账号也不用备案。音频各自从各家平台取，房间里只同步当前歌曲和进度。

**歌词** — 全屏歌词页，当前一句放大，译文贴在原文下面，点任意一行跳到那个时间点。桌面歌词是独立的透明窗口，锁定时鼠标穿透，移上去仍可拖动和调字号。

**评论** — 四家能读评论，发评论支持网易云、QQ、酷狗，汽水只能读。

**外观** — 深浅两套主题，可以跟随系统；界面颜色从封面取。首页从上到下：每日推荐、上次听到、四个入口、三块推荐、最近八张，每块都能单独关掉。动态背景接 Steam 版 Wallpaper Engine：场景包、视频、网页、图片都行。

**系统** — 关窗口只是收进托盘，音乐继续播；真正退出走托盘右键菜单。任务栏缩略图按钮、系统媒体控制面板、硬件媒体键都接上了。备份导出一个 JSON，里面是设置、曲库、歌单、播放历史与收听统计；登录状态不在里面。

设置分四组十七页：外观、首页与媒体库、动效、桌面歌词 / 播放控制、音源与音质、歌词、推荐与漫游、一起听 / 通用、快捷键、下载、存储与清理、在线平台、更新与关于 / 维护、恢复默认。

## 它不做什么

- **不做曲库。** 拿不到版权，它一直是各平台的客户端。
- **不绕过付费。** 能播的只有你账号本来就有权限播的。加密音频、会员音质、付费专辑都不碰，界面会直说原因（需要会员 / 地区限制 / 只有试听 / 已下架）。
- **不上传。** 曲库、歌单、播放历史、收听统计都存本地，没有遥测，没有崩溃上报。

## 音源

| 来源 | 状态 |
| --- | --- |
| 本机文件 | 可用 |
| 网易云音乐 | 可用，不登录也能搜和播一部分 |
| QQ 音乐 | 可用，不登录只能播免费歌 |
| 酷狗音乐 | 可用（含概念版签名） |
| 汽水音乐 | 可用 |
| B 站 | 可用，把视频当歌听（DASH 音频轨，最高 192k），没有歌词 |
| Spotify / Apple Music / Navidrome / Jellyfin | 未实现，代码里留了接入位置 |

五个平台都是**非官方接入，没有得到任何授权**。网易云走社区逆向接口 [NeteaseCloudMusicApiEnhanced](https://github.com/neteasecloudmusicapienhanced/api-enhanced)，QQ 音乐走 [@yakult-green-tea/qq-music-api](https://www.npmjs.com/package/@yakult-green-tea/qq-music-api)（在主进程里当本地 Koa 服务跑），酷狗和汽水是照着网页端与 App 的接口自己接的。

四家的官方开放接口都不面向个人桌面软件，所以只有逆向这一条路。这意味着：仅供个人学习自用（这类接口属于未授权访问，也违反平台服务条款）；随时可能失效（平台改版、风控升级都可能让它坏掉，账号也有被风控的风险）；未登录时能听的更少（网易云给免费曲整首、付费曲试听，QQ 能播免费曲 128k）。

## 你的数据

默认什么都不上传。需要联网的地方只有这几处，多数要你主动触发：

- **音乐文件与索引**：全在本机，不上传。
- **登录凭据**：用 Windows 的 DPAPI 加密后只存本机，明文不落盘、不进日志。每个档案一份，退出登录就清掉。
- **在线歌词**：优先读音频旁的 `.lrc`；本机没有、且开着「在线歌词」（默认关）时才去 [lrclib.net](https://lrclib.net) 查，结果缓存在本机。
- **缓存**：在线音频在 `%APPDATA%\aurora-player\media-cache`（默认 2 GB，超了按最久未听先删），封面在 `cover-cache`（200 MB）。
- **更新检查**：读 GitHub 公开接口，可以改成手动。

例外是首页的推荐位——打开首页会向平台要一次公开推荐，不需要登录。另外在线播放本身，搜索词和 cookie 最终都会发到平台服务器；上面说的是 Aurora 自己怎么存，不是「用了就不联网」。

## 常见问题

**安装时被 Windows 拦了？** 点「更多信息」→「仍要运行」。

**不登录能听吗？** 能。免费歌不登录也能搜能播，付费曲看账号权限。

**弹窗说这首歌播不了？** 界面会写明是哪一种原因。这是平台的权限判断，软件不会绕过。

**点关闭按钮没退出？** 这是故意的，关窗口只是收进托盘。要退出走托盘右键菜单，或在设置里改成关闭即退出。

**换了账号，歌单没变？** 侧栏底部「我的」里切换档案。每个档案绑一套账号、文件夹和播放偏好。

**壁纸库说读不到壁纸？** 需要 Steam 版 Wallpaper Engine，并且创意工坊里下载过至少一张。

## 已知限制

- 五个在线平台都依赖第三方接口，随时可能失效。
- 安装包没有代码签名。
- 歌词：四个平台能取词（B 站没有）；译文是平台自带的另一条轨，界面把它并到原文行下。逐字只对增强 LRC 生效，四家接口都只给整行时间。
- 关注艺人里 QQ 与酷狗的艺人没有可打开的详情页（平台协议里没这个接口），这些名字就只是文字，不做成按钮。
- 界面只有中文；音质、外观、快捷键这些设置是设备级的，不跟档案走。

## 开发

需要 Node.js 22 或更新版本（测试直接拿 `node --test` 跑 TypeScript，靠的是 Node 自带的类型剥离）。

```bash
npm install
npm run dev        # 开发模式：热更新 + Electron 窗口
npm run check      # 类型检查 + 测试 + 四项审计
npm run dist       # 打 Windows 安装包到 release/
```

国内网络下 `npm install` 可能卡在下载 Electron 二进制。在项目根目录建一个 `.npmrc`（这个文件有意没有提交）：

```ini
registry=https://registry.npmmirror.com
electron_mirror=https://npmmirror.com/mirrors/electron/
```

工程流程见 [CONTRIBUTING.md](CONTRIBUTING.md)，每版改了什么见 [CHANGELOG.md](CHANGELOG.md)，接下来做什么见 [docs/roadmap.md](docs/roadmap.md)，维护与回滚见 [docs/maintenance.md](docs/maintenance.md)，架构与接缝见 [docs/architecture.md](docs/architecture.md)，完整介绍（含可复现的工程数据）见 [docs/introduction.md](docs/introduction.md)。

## 致谢

界面与交互参考过下面几个播放器，没有使用它们的任何代码。

- [Mineradio](https://github.com/XxHuberrr/Mineradio)（XxHuberrr，GPL-3.0，已停更）：电影镜头、粒子视觉与歌词舞台。Aurora 的歌词页方向受它启发，视觉系统与播放内核是独立实现。
- [folia](https://github.com/chthollyphile/folia-major)（chthollyphile，闭源）：搜索页的来源标签、本地与在线共用一套卡片。
- [QueMusic](https://github.com/bronekox/quemusic)（GPL-3.0）：导航与搜索的分工（搜索是动作，不是目的地）。
- [Rhine Music Database](https://github.com/MikeQu223/Rhine-Music-Database)（MIT）：一级导航按意图分，平台与来源不进一级。
- [webwallgl](https://github.com/oneincase/webwallgl)（oneincase，MIT）：Wallpaper Engine 场景（`.pkg`）的 WebGL 渲染器。
- [Klang](https://github.com/gwj0323/klang)（GPL-3.0）：设计文档的写法与「处理过程可查看」的态度。

演示曲库里的歌词是为这个项目原创写的，不是任何已发表歌曲的歌词。

## 许可

MIT，见 [LICENSE](LICENSE)。
