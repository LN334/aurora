# Aurora · 极光

> **本仓库只作归档，新版在 [aurora-next](https://github.com/LN334/aurora-next) 继续。** 0.16.1 是这里的最后一版，旧版不会自动升级，请到新仓库下载 0.1.0 起的安装包。

<p align="center"><img src="build/icon.png" width="104" height="104" alt="Aurora"></p>

<p align="center">音乐播放器，将多个平台的曲库合成一份</p>

<p align="center">
  <a href="https://github.com/LN334/aurora/releases/latest"><img alt="版本" src="https://img.shields.io/github/v/release/LN334/aurora?label=%E7%89%88%E6%9C%AC&color=36aef3"></a>
  <img alt="平台" src="https://img.shields.io/badge/%E5%B9%B3%E5%8F%B0-Windows%2010%20%2F%2011-2ad9c8">
  <a href="https://github.com/LN334/aurora/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/LN334/aurora/ci.yml?label=CI&color=36aef3"></a>
  <a href="LICENSE"><img alt="许可" src="https://img.shields.io/github/license/LN334/aurora?label=%E8%AE%B8%E5%8F%AF&color=8f5cf0"></a>
  <a href="https://github.com/LN334/aurora/releases"><img alt="下载" src="https://img.shields.io/github/downloads/LN334/aurora/total?label=%E4%B8%8B%E8%BD%BD&color=d9524e"></a>
</p>

<p align="center">
  <a href="https://github.com/LN334/aurora/releases/latest">下载</a> ·
  <a href="https://github.com/LN334/aurora/issues">反馈</a>
</p>

---

## 项目简介

Aurora（极光）是面向 Windows 的桌面音乐播放器，以多平台统一曲库为核心。来源为网易云音乐、QQ 音乐、酷狗音乐、汽水音乐与本机文件夹。同一曲目在多个平台存在时只占一行，行内色点标出来源平台，播放时按设置的平台优先级依次尝试取流。

界面采用单窗口三分区：侧栏、内容区与播放条。顶栏默认收在窗口上方，鼠标碰屏幕顶部才滑下；播放条在没歌时收成底部一条细线，有歌时回到 76px。播放条顶部为常驻进度线；播放页与桌面歌词共用同一份逐行歌词。设置分为外观、播放、音源、快捷键、关于五栏。

## 安装

在 Releases 页下载 `Aurora-x.y.z-Setup.exe`，安装到当前用户目录，无需管理员权限。

安装包未做代码签名，Windows SmartScreen 会拦截一次：选择「更多信息」，再选择「仍要运行」。

系统要求 Windows 10 / 11，64 位。


## 功能

**搜索。** 已启用的在线平台并行检索，结果交错合并。歌曲、歌手、专辑分三类；同类结果按曲名与首位歌手去重，多平台同曲合并为一行。搜索收在独立的居中浮层里，`Ctrl K` 或侧栏「搜索」唤出，`Esc` 关闭；浮层保留最近十二条搜索词，↑ ↓ 在结果之间移动，回车按当前分类打开第一条，也可从「查看全部结果」进入独立结果页。

**播放。** 队列可查看与跳转。支持顺序、列表循环、单曲循环、随机四种模式，可调倍速与音量。音质按平台分别设置：网易云有标准到母带八档，QQ 到母带，酷狗到无损，汽水与 B 站各有自己的档位。平台缺少该档位时自动降级，播放条显示实际取到的档位，点开档位标签即可切换该平台的档位，不必进设置。

**榜单。** 各平台榜单按原样呈现。Aurora 综合榜把同一曲目在多家榜单中的名次折算为积分，按设置的平台优先级加权排序，覆盖热歌、新歌、飙升、说唱、电音、国风、ACG、综艺、古典、外语十类。

**漫游。** 以平台私人电台为源持续取歌，不显示总数，不分页。未登录时退化为按热度推荐。

**歌词。** 播放页显示逐行歌词，当前行按行内时间扫光，点击任意行跳转到对应时间点。桌面歌词为独立透明置顶窗口：锁定后鼠标穿透，指针移入时浮出控制条；窗口位置在关闭后保留，主窗口进入全屏时自动隐藏。

**均衡器。** 十段均衡，范围 ±12 dB，内置五组预设；面板顶部是实时频谱、时域波形与峰值 / RMS / 削波读数，调推子时能直接看出有没有开始削波。默认开启，开关只在设置 → 播放；关掉后声音走原样，播放界面上的均衡器入口一并置灰。

**下载。** 右键任意曲目可下载到音乐文件夹；播放时优先读本地文件，断网也能放。设置页「播放 → 下载」可查看进度、定位文件与移除。

**系统媒体控件。** 接系统媒体控制：Windows 媒体浮层、键盘媒体键与蓝牙耳机按键都能读取曲目、封面与进度，并控制播放、切歌与拖动位置。

**歌单。** 可新建歌单，并把曲目加入同一平台的自建歌单；右键菜单提供加入歌单、下载与复制歌名。

**诊断。** 设置页列出在线缓存、封面缓存与日志的磁盘占用，可一键导出诊断文本；导出内容不含登录凭据。

**背景。** 支持本地图片、视频，以及 Steam 版 Wallpaper Engine 已订阅的场景包；遮罩浓度与模糊半径可调。

**本机库。** 添加文件夹后递归扫描音频文件，读取标签与内嵌封面，按目录分组。自动扫描会跳过 Windows、Program Files、ProgramData 等系统目录；手动添加的文件夹不受限。

**更新。** 通过 GitHub Releases 检查新版本，下载完成后重启安装。


## 平台

| 来源 | 状态 |
| --- | --- |
| 本机文件夹 | 可用 |
| 网易云音乐 | 可用；未登录可搜索并播放部分曲目 |
| QQ 音乐 | 可用；播放需扫码登录 |
| 酷狗音乐 | 可用；播放需扫码登录 |
| 汽水音乐 | 可用；播放需扫码登录 |
| B 站 | 可用；搜索与播放，无需登录 |

五家在线接入均为非官方，未获平台授权：网易云音乐经 [NeteaseCloudMusicApiEnhanced](https://github.com/neteasecloudmusicapienhanced/api-enhanced)，QQ 音乐经 [@yakult-green-tea/qq-music-api](https://www.npmjs.com/package/@yakult-green-tea/qq-music-api)（在主进程内以本地服务运行），酷狗、汽水与 B 站按网页端与客户端接口实现。

平台官方开放接口不面向个人桌面软件，故只能采用上述方式。由此带来三点：仅供个人学习与自用（该类接口属未授权访问，并违反平台服务条款）；接口可能随时失效；账号存在被风控的可能。

## 数据

默认不上传任何数据。需要联网的环节如下：

- **登录凭据**：加密后仅存本机，不写入日志。
- **音频**：本机文件直接读取；在线音频经本地代理流式转发；播放过的音频默认缓存在本机，上限可调，可设为不缓存并随时清除。
- **歌词**：随歌曲信息向平台请求，结果缓存在内存中，不写入磁盘。
- **更新检查**：读取 GitHub Releases 公开信息。

在线播放与搜索本身仍需向平台服务器发起请求，上述说明指 Aurora 自身的存储行为。

## 已知限制

- 五家在线接口均为第三方实现，可能随时失效。
- B 站只提供搜索与音频播放，没有歌词、歌单与艺人页。
- 安装包未做代码签名。
- 界面仅提供中文。
- 歌词译文依赖平台返回，部分曲目只有原文。
- 未登录时，QQ 音乐、酷狗音乐与汽水音乐不能取流。
- 母带、环绕与沉浸仅网易云提供，且需要对应会员；其余平台最高到无损。
- 下载保存平台给的原始文件，不做转码；失败后整曲重下，不续传。
- 只有同一平台的自建歌单能收该平台的曲目，跨平台加歌上游不支持。

## 安全

漏洞请按 [SECURITY.md](SECURITY.md) 的渠道私下报告，不要在公开 issue 中贴可利用细节。安装包未签名、在线接口为第三方逆向实现等已知风险，同样记在该文件中。

## 开发

需要 Node.js 22 或更新版本。

```bash
npm install
npm run dev        # 开发模式：热更新 + Electron 窗口
npm run typecheck  # 类型检查
npm test           # 单元测试
npm run dist       # 打包 Windows 安装包到 release/
```

国内网络下 npm 与 Electron 二进制下载较慢，可在项目根目录新建 `.npmrc`：

```ini
registry=https://registry.npmmirror.com
electron_mirror=https://npmmirror.com/mirrors/electron/
```

打包所需的环境变量与产物说明见 `package.json` 的 `build` 字段。

## 致谢

界面与交互参考以下项目，未使用其代码。

- [Mineradio](https://github.com/XxHuberrr/Mineradio)（XxHuberrr，GPL-3.0，已停止维护）：歌词舞台与整体视觉方向。
- [folia](https://github.com/chthollyphile/folia-major)（chthollyphile，闭源）：搜索页的来源标签，本地与在线共用一套卡片。
- [QueMusic](https://github.com/bronekox/quemusic)（GPL-3.0）：搜索与导航的职责划分。
- [Rhine Music Database](https://github.com/MikeQu223/Rhine-Music-Database)（MIT）：一级导航按意图划分。
- [webwallgl](https://github.com/oneincase/webwallgl)（oneincase，MIT）：Wallpaper Engine 场景包的 WebGL 渲染。

## 许可

MIT，见 [LICENSE](LICENSE)。
