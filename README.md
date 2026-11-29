<p align="center"><img src="build/icon.png" width="104" height="104" alt="Aurora"></p>

<h1 align="center">Aurora · 极光</h1>

<p align="center">一个 Windows 桌面音乐播放器。五家平台的账号，加你电脑里的文件夹，合成一份列表。</p>

<p align="center">
  <a href="https://github.com/LN334/aurora/releases/latest"><img alt="版本" src="https://img.shields.io/github/v/release/LN334/aurora?label=%E7%89%88%E6%9C%AC&color=36aef3"></a>
  <img alt="平台" src="https://img.shields.io/badge/%E5%B9%B3%E5%8F%B0-Windows%2010%20%2F%2011-2ad9c8">
  <a href="LICENSE"><img alt="许可" src="https://img.shields.io/github/license/LN334/aurora?label=%E8%AE%B8%E5%8F%AF&color=8f5cf0"></a>
  <a href="https://github.com/LN334/aurora/releases"><img alt="下载" src="https://img.shields.io/github/downloads/LN334/aurora/total?label=%E4%B8%8B%E8%BD%BD&color=d9524e"></a>
</p>

<p align="center">
  <a href="README.en.md">English</a> ·
  <a href="https://github.com/LN334/aurora/releases/latest">下载</a> ·
  <a href="CHANGELOG.md">更新日志</a> ·
  <a href="docs/introduction.md">项目介绍</a> ·
  <a href="https://github.com/LN334/aurora/issues">反馈</a>
</p>

---

## 项目简介

Aurora（极光）是一个以「多平台统一曲库」为核心的 Windows 桌面音乐播放器，支持网易云音乐、QQ 音乐、酷狗音乐、汽水音乐、B 站与本地音乐库。它把五家平台的账号与本机的音乐文件夹合成同一份列表：同一首歌不管在几家平台都有，都只占一行，卡片与详情页上的色点标出哪几家能放，播放时按你排好的音源顺序挑一个能播的声音。

除了播放本身，它还提供私人的流式漫游、全屏与桌面歌词、局域网与跨网络的「一起听」、四家平台的评论、跟随封面取色的玻璃界面，以及接 Steam 版 Wallpaper Engine 的动态背景；窗口关掉只是收进托盘，任务栏缩略图、系统媒体面板与硬件媒体键都已接上。

发布形态是 Electron 桌面版：安装包从 Releases 下载，装进当前用户目录。源码用 Node.js 22 以上的工具链构建，`npm run dev` 起开发窗口，`npm run check` 跑类型检查、测试与四项审计，`npm run dist` 打出 Windows 安装包。

当前版本 **0.10.3**（2026-11-29）。

> 还在实验阶段，是个人作品，不是成熟产品。界面与功能随时会改，别拿它存唯一的音乐库。

## 装上

到 [Releases](https://github.com/LN334/aurora/releases/latest) 下 `Aurora-x.y.z-Setup.exe`，装进当前用户目录，不需要管理员权限。

安装包没有代码签名，SmartScreen 会拦一次：点「更多信息」，再点「仍要运行」。

系统 Windows 10 / 11，64 位。

第一次打开会先问从哪儿给你推歌。可以登录，也可以先用没登录的好——不登录能搜、能播免费歌，只是没有每日推荐、红心、收藏和关注。界面上哪家没登录，那家的推荐位会空着，不假装有。

## 能做什么

**找到歌。** 五个平台一起搜，结果并排；能搜歌、专辑、艺人。搜到的东西点进去就是那一页——能打开才做成按钮，这个平台没这一页，名字就只是名字（QQ 与酷狗没有艺人页，汽水没有专辑页）。

**听歌。** 同一首歌在几家都有，按你排的音源顺序挑，本机排最后。每个平台可以单独设音质档，正在播的不会被打断。在线歌能存到本地；听过的自动留一份，默认 2 GB，可以改小、可以关。

**认人。** 收藏的专辑、关注的艺人按名字合并成一张卡，卡上的色点告诉你哪几家有；点进去是合并后的曲目，行上标出这首歌来自哪家。

**接着听。** 每日推荐、上次听到、三块推荐（歌单、专辑、新歌）、最近听过，各自能关。不喜欢现状就「换一批」。

**漫游。** 一首接一首放下去，不报总数、不分页，就是一直有下一首；去听歌单或专辑就退出。

**一起听。** 同一个 WiFi 开个房间，别人点邀请链接进来，也可以照「地址 + 房间码」手填，房间能加一道密码。跨网络就用 Cloudflare 快速隧道挂到 `wss://`，不用账号也不用备案。音频各自从平台取，房间只同步当前歌曲和进度。

**看歌词。** 全屏页里当前一句放大，译文小一号贴在原文下，点任意一行跳到那个时间点。桌面歌词是独立透明窗口，锁定时鼠标穿透，移上去仍能拖动、调字号。

**读评论。** 四家都能读；发评论支持网易云、QQ、酷狗，汽水只能读。

**换样子。** 深浅两套，可跟随系统；界面颜色从封面取。动态背景支持场景包、视频、网页和图片。

**当桌面软件用。** 关窗口收托盘，托盘菜单才是真退出；任务栏缩略图、系统媒体面板、硬件媒体键都接上了。备份导出一个 JSON：设置、曲库、歌单、播放历史、收听统计，不含登录状态。

设置分四组十七页：外观、首页与媒体库、动效、桌面歌词；播放控制、音源与音质、歌词、推荐与漫游、一起听；通用、快捷键、下载、存储与清理、在线平台、更新与关于；维护、恢复默认。

## 不做什么

- **不做曲库。** 拿不到版权，它一直是各平台的客户端。
- **不绕开付费。** 能放的只有你账号本来就有权限放的。加密音频、会员音质、付费专辑都不碰，界面直接写原因：需要会员 / 地区限制 / 只有试听 / 已下架。
- **不上传。** 曲库、歌单、历史、统计都存本机，没有遥测，没有崩溃上报。

## 平台

| 来源 | 状态 |
| --- | --- |
| 本机文件 | 可用 |
| 网易云音乐 | 可用；不登录也能搜、能播一部分 |
| QQ 音乐 | 可用；不登录只能播免费歌 |
| 酷狗音乐 | 可用（含概念版签名） |
| 汽水音乐 | 可用 |
| B 站 | 可用；视频当歌听（DASH 音频轨，最高 192k），没有歌词 |
| Spotify / Apple Music / Navidrome / Jellyfin | 未实现，代码里留了接入位置 |

这五家都是**非官方接入，没有得到任何授权**：网易云走社区逆向接口 [NeteaseCloudMusicApiEnhanced](https://github.com/neteasecloudmusicapienhanced/api-enhanced)，QQ 音乐走 [@yakult-green-tea/qq-music-api](https://www.npmjs.com/package/@yakult-green-tea/qq-music-api)（在主进程里当本地 Koa 服务跑），酷狗和汽水照网页端与 App 的接口自己接。

四家官方开放接口都不面向个人桌面软件，所以只剩这条路。这意味着：仅供个人学习自用（这类接口属于未授权访问，也违反平台服务条款）；随时可能失效（平台改版、风控升级都可能让它坏掉，账号也有被风控的风险）；不登录能听的更少（网易云给免费曲整首、付费曲试听，QQ 能播免费曲 128k）。

## 你的数据

默认什么都不上传。要联网的只有这几处，大多得你主动触发：

- **音乐与索引**：全在本机。
- **登录凭据**：Windows DPAPI 加密后只存本机，明文不落盘、不进日志；每个档案一份，退出登录就清掉。
- **在线歌词**：先读音频旁的 `.lrc`；本机没有、且开着「在线歌词」（默认关）时才去 [lrclib.net](https://lrclib.net) 查，结果缓存在本机。
- **缓存**：在线音频在 `%APPDATA%\aurora-player\media-cache`（默认 2 GB，超了按最久未听先删），封面在 `cover-cache`（200 MB）。
- **更新检查**：读 GitHub 公开接口，可以改成手动。

例外是首页推荐位——打开首页会向平台要一次公开推荐，不需要登录。另外在线播放本身，搜索词和 cookie 最终都会发到平台服务器；上面说的是 Aurora 自己怎么存，不是「用了就不联网」。

## 遇到问题

**安装被拦了？** 点「更多信息」→「仍要运行」。

**不登录能听吗？** 能。免费歌不登录也能搜能播，付费曲看账号权限。

**弹窗说这首歌播不了？** 界面会写明是哪一种原因。这是平台的权限判断，软件不会绕过去。

**点关闭没退出？** 故意的，关窗口只是收进托盘。要退出走托盘右键菜单，或在设置里改成关闭即退出。

**换了账号，歌单没变？** 侧栏底部「我的」里切换档案。每个档案绑一套账号、文件夹和播放偏好。

**壁纸库说读不到壁纸？** 需要 Steam 版 Wallpaper Engine，且创意工坊里下载过至少一张。

## 已知限制

- 五个在线平台都靠第三方接口，随时可能失效。
- 安装包没有代码签名。
- 歌词：四家能取词（B 站没有）；译文是平台另一条轨，界面并到原文行下；逐字只对增强 LRC 生效，四家接口都只给整行时间。
- 关注列表里 QQ 与酷狗的艺人没有可打开的详情页，这些名字不抬升，也不做成按钮。
- 界面只有中文；音质、外观、快捷键是设备级设置，不跟档案走。

## 开发

需要 Node.js 22 或更新版本（测试直接拿 `node --test` 跑 TypeScript，靠 Node 自带的类型剥离）。

```bash
npm install
npm run dev        # 开发模式：热更新 + Electron 窗口
npm run check      # 类型检查 + 测试 + 四项审计
npm run dist       # 打 Windows 安装包到 release/
```

国内网络下 `npm install` 可能卡在下载 Electron 二进制。在项目根目录建 `.npmrc`（有意不提交）：

```ini
registry=https://registry.npmmirror.com
electron_mirror=https://npmmirror.com/mirrors/electron/
```

工程流程见 [CONTRIBUTING.md](CONTRIBUTING.md)，每版改了什么见 [CHANGELOG.md](CHANGELOG.md)，接下来做什么见 [docs/roadmap.md](docs/roadmap.md)，维护与回滚见 [docs/maintenance.md](docs/maintenance.md)，架构与接缝见 [docs/architecture.md](docs/architecture.md)，完整介绍（含可复现的工程数据）见 [docs/introduction.md](docs/introduction.md)。

## 致谢

界面与交互参考过下面几个播放器，没有用它们的任何代码。

- [Mineradio](https://github.com/XxHuberrr/Mineradio)（XxHuberrr，GPL-3.0，已停更）：电影镜头、粒子视觉与歌词舞台。Aurora 的歌词页方向受它启发，视觉系统与播放内核是独立实现。
- [folia](https://github.com/chthollyphile/folia-major)（chthollyphile，闭源）：搜索页的来源标签、本地与在线共用一套卡片。
- [QueMusic](https://github.com/bronekox/quemusic)（GPL-3.0）：导航与搜索的分工（搜索是动作，不是目的地）。
- [Rhine Music Database](https://github.com/MikeQu223/Rhine-Music-Database)（MIT）：一级导航按意图分，平台与来源不进一级。
- [webwallgl](https://github.com/oneincase/webwallgl)（oneincase，MIT）：Wallpaper Engine 场景包（`.pkg`）的 WebGL 渲染器。
- [Klang](https://github.com/gwj0323/klang)（GPL-3.0）：设计文档的写法与「过程可查看」的态度。

演示曲库里的歌词是为这个项目原创写的，不是任何已发表歌曲的歌词。

## 许可

MIT，见 [LICENSE](LICENSE)。
