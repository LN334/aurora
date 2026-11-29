/**
 * 设置页的目录与搜索索引。
 *
 * 三级结构：一级分组 → 二级页 → 页内卡片 → 行。目录只在这里定义一次，
 * 左侧导航、页标题、搜索都读同一份，免得三处各写一套名字。
 */

type SettingsGroupId = 'look' | 'listen' | 'app' | 'advanced'

export type SettingsIcon =
  | 'sliders'
  | 'library'
  | 'wave'
  | 'desktopLyrics'
  | 'play'
  | 'volume'
  | 'lyrics'
  | 'compass'
  | 'user'
  | 'settings'
  | 'list'
  | 'download'
  | 'folder'
  | 'album'
  | 'refresh'
  | 'trash'

export type SettingsPageId =
  | 'appearance'
  | 'home'
  | 'motion'
  | 'overlay'
  | 'playback'
  | 'quality'
  | 'lyrics'
  | 'recommend'
  | 'party'
  | 'general'
  | 'keys'
  | 'downloads'
  | 'storage'
  | 'platforms'
  | 'update'
  | 'maintenance'
  | 'reset'

interface SettingsPageDef {
  id: SettingsPageId
  label: string
  group: SettingsGroupId
  icon: SettingsIcon
  /** 搜索用的别名：口语叫法、相关功能。 */
  words: string
}

export const SETTINGS_PAGES: SettingsPageDef[] = [
  {
    id: 'appearance',
    label: '外观',
    group: 'look',
    icon: 'sliders',
    words: '主题 深色 浅色 跟随系统 背景 模糊 亚克力 磨砂 取色 主色 图标 壁纸'
  },
  {
    id: 'home',
    label: '首页与媒体库',
    group: 'look',
    icon: 'library',
    words: '首页 推荐 歌单 专辑 新歌 最近听过 分区 媒体库 列表 密度 行高'
  },
  {
    id: 'motion',
    label: '动效',
    group: 'look',
    icon: 'wave',
    words: '动画 动效 减少动效 粒子 舞台 密度 速度 大小 性能'
  },
  {
    id: 'overlay',
    label: '桌面歌词',
    group: 'look',
    icon: 'desktopLyrics',
    words: '桌面歌词 悬浮 锁定 悬停 字号 下一句 翻译 译文 对齐'
  },
  {
    id: 'playback',
    label: '播放控制',
    group: 'listen',
    icon: 'play',
    words: '播放 切歌 交叉淡化 淡入淡出 过渡'
  },
  {
    id: 'quality',
    label: '音源与音质',
    group: 'listen',
    icon: 'volume',
    words: '音源 优先级 顺序 音质 标准 较高 极高 无损 会员 网易云 QQ 酷狗 汽水'
  },
  {
    id: 'lyrics',
    label: '歌词',
    group: 'listen',
    icon: 'lyrics',
    words: '歌词 在线歌词 逐字 翻译 字号 播放页'
  },
  {
    id: 'recommend',
    label: '推荐与漫游',
    group: 'listen',
    icon: 'compass',
    words: '推荐 漫游 每日推荐 歌单 专辑 新歌 平台 登录 引导'
  },
  {
    id: 'party',
    label: '一起听',
    group: 'listen',
    icon: 'user',
    words: '一起听 房间 端口 转发 隧道 樱花 frpc 密钥'
  },
  {
    id: 'general',
    label: '通用',
    group: 'app',
    icon: 'settings',
    words: '通用 启动页面 开机自启 关闭窗口 托盘 最小化 休眠 恢复队列 缩放 全屏'
  },
  {
    id: 'keys',
    label: '快捷键',
    group: 'app',
    icon: 'list',
    words: '快捷键 热键 键位 全局 录制 冲突 重置'
  },
  {
    id: 'downloads',
    label: '下载',
    group: 'app',
    icon: 'download',
    words: '下载 目录 保存 格式 原格式 MP3 FLAC M4A 码率 转码 ffmpeg'
  },
  {
    id: 'storage',
    label: '存储与清理',
    group: 'app',
    icon: 'folder',
    words: '存储 缓存 上限 清理 垃圾 日志 崩溃 数据目录 磁盘'
  },
  {
    id: 'platforms',
    label: '在线平台',
    group: 'app',
    icon: 'album',
    words: '在线平台 网易云 QQ 音乐 酷狗 汽水 登录 重连 状态'
  },
  {
    id: 'update',
    label: '更新与关于',
    group: 'app',
    icon: 'refresh',
    words: '更新 版本 检查 自动 关于 协议 反馈 Issue 仓库 运行环境'
  },
  {
    id: 'maintenance',
    label: '维护',
    group: 'advanced',
    icon: 'settings',
    words: '维护 内存 释放 显卡 加速 GPU 日志 导出 备份 导入 重启'
  },
  {
    id: 'reset',
    label: '恢复默认',
    group: 'advanced',
    icon: 'trash',
    words: '恢复默认 重置 清空 设置 偏好 还原'
  }
]

export const SETTINGS_GROUPS: { id: SettingsGroupId; label: string; pages: SettingsPageDef[] }[] = [
  {
    id: 'look',
    label: '界面',
    pages: SETTINGS_PAGES.filter((page) => page.group === 'look')
  },
  {
    id: 'listen',
    label: '播放',
    pages: SETTINGS_PAGES.filter((page) => page.group === 'listen')
  },
  {
    id: 'app',
    label: '应用',
    pages: SETTINGS_PAGES.filter((page) => page.group === 'app')
  },
  {
    id: 'advanced',
    label: '高级',
    pages: SETTINGS_PAGES.filter((page) => page.group === 'advanced')
  }
]

export function settingsPage(id: SettingsPageId): SettingsPageDef {
  return SETTINGS_PAGES.find((page) => page.id === id) ?? SETTINGS_PAGES[0]
}
