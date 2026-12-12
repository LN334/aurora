# 安全策略

Aurora 是本地运行的 Windows 桌面播放器，没有服务端。本文说明支持范围、漏洞报告渠道，以及实现层面已经做的与有意未做的安全取舍。

**English readers:** this project's security policy is maintained in Chinese. Report vulnerabilities privately through this repository's **Security** tab → **Report a vulnerability**.

## 支持的版本

只对[最新发布版](https://github.com/LN334/aurora/releases/latest)提供安全修复。旧版本不回补，升级即修复。

## 报告漏洞

请勿在公开 issue 中披露可利用细节。

- **首选**：仓库 **Security** 选项卡 → **Report a vulnerability**。内容仅维护者可见，讨论、修复与披露都在该渠道内完成。
- **若该入口不可见**：新建 issue，只写受影响版本与影响面（不写复现细节），说明需要私下沟通，由维护者转入私有渠道。

报告请包含：

- 受影响的版本号与平台
- 复现步骤，或能稳定触发的最小输入
- 影响面：能否读取本机文件、能否取得登录凭据、能否执行代码、能否向内网发起请求
- 是否已在其他平台披露

**响应**：7 天内首次回应。确认后在 90 天内发布修复，或说明不修复的理由。修复发布时会征得报告者同意，在 Release 说明中致谢。

## 安全设计

| 面 | 现状 |
| --- | --- |
| 渲染层 | 两个窗口均启用 `contextIsolation`，关闭 `nodeIntegration`；页面只能经 preload 暴露的 IPC 通道使用主进程能力 |
| 凭据 | 各平台登录态经 Electron `safeStorage`（Windows 下为 DPAPI）加密后写入用户数据目录，明文不落盘，不进日志 |
| 日志 | `%APPDATA%\Aurora2\logs\aurora.log` 不含凭据；导出诊断文本前剔除登录信息 |
| 本地服务 | QQ 音乐与酷狗的接口服务在子进程中启动，绑 `127.0.0.1` 与随机端口，不监听局域网可达地址 |
| 在线音频代理 | `aurora-remote://` 只接受 `http` 与 `https`，并拒绝回环、私有网段、链路本地、CGNAT 与组播地址，页面无法借它访问内网 |
| 本机媒体 | `aurora-media://` 只服务已加入曲库的本地文件 |
| 更新 | 经 GitHub REST API 读取 Release 资产，下载完成后校验 `sha512` |
| 依赖 | 锁定 `package-lock.json`，Dependabot 监控已知漏洞 |

## 已知风险

- **安装包未做代码签名。** 首次运行会触发 SmartScreen，选择「更多信息」再选「仍要运行」即可。请只从本仓库 Releases 页下载；来源不明的 `Aurora-*-Setup.exe` 一律按不可信处理。
- **在线接口为第三方逆向实现。** 登录凭据会由本应用转发至对应平台，存在被风控识别的可能。这是该类接口固有的风险，不属于本项目的代码安全边界。
- **`vendor/KuGouMusicApi` 内含酷狗客户端自带的微信常量。** 其中的 `wx_appid`、`wx_lite_appid`、`wx_secret`、`wx_lite_secret` 来自该逆向项目的上游公开仓库，是酷狗音乐用于微信扫码登录的客户端标识，不是本项目或仓库所有者的凭据，也无从由本仓库吊销或轮换。GitHub 的 secret scanning 会对前两个 AppID 报警，已在 Security → Secret scanning 中按「不会修复」记录。这些值会随发行包一起分发，属既定的功能依赖。
- **`safeStorage` 的边界是当前 Windows 用户。** 以同一账号运行的其他进程可以解密本应用的凭据。能以此身份执行代码的攻击者不在防护范围内。
- **第三方依赖的开发期漏洞。** `devDependencies` 中出现的漏洞不会进入发行产物，但仍会跟踪并按可行版本升级。其中 `glob@7.2.3`（经 `electron-winstaller` → `temp` → `rimraf@2` 引入）目前没有可走的自动修复路径：`rimraf@2` 只接受回调式 API，而 `glob@14` 只提供 Promise 接口，强行覆盖会直接打断打包；Dependabot 对该条同样返回 `fix_available: false` 并以 `rimraf` 为阻塞项。这条链只在 Squirrel.Windows 目标下执行，本项目只产出 NSIS 安装包，因此保留并在 Dependabot 配置中忽略该版本区间。

## 不在范围内

- 上游接口失效、限流、封号与地区限制
- 未签名引发的 SmartScreen 提示
- 需要管理员权限或物理接触本机才能利用的问题
- 与本项目无直接关系的第三方包漏洞；请向其维护者报告
- 社会工程与账号被盗

## 加固建议

- 定期从 Releases 页更新到最新版本
- 不使用来源不明的代理或修改版安装包
- 与他人共用电脑时，卸载前在安装器提示中一并删除用户数据
