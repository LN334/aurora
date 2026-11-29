import { useEffect, useState } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { useSettingsPage } from '../../features/settings/store'
import { useUpdate } from '../../features/updates/store'
import {
  Album,
  Compass,
  DesktopLyrics,
  Download,
  Folder,
  Library,
  List,
  Lyrics,
  Play,
  Refresh,
  ChevronLeft,
  Settings,
  Sliders,
  Trash,
  User,
  Volume,
  Wave
} from '../../ui/icons'
import {
  SETTINGS_GROUPS,
  SETTINGS_PAGES,
  settingsPage
} from './schema'
import type { SettingsIcon, SettingsPageId } from './schema'
import { AppearancePane } from './panes/AppearancePane'
import { HomePane } from './panes/HomePane'
import { MotionPane } from './panes/MotionPane'
import { OverlayPane } from './panes/OverlayPane'
import { PlaybackPane } from './panes/PlaybackPane'
import { QualityPane } from './panes/QualityPane'
import { LyricsPane } from './panes/LyricsPane'
import { RecommendPane } from './panes/RecommendPane'
import { PartyPane } from './panes/PartyPane'
import { GeneralPane } from './panes/GeneralPane'
import { HotkeysPane } from './panes/HotkeysPane'
import { DownloadPane } from './panes/DownloadPane'
import { StoragePane } from './panes/StoragePane'
import { PlatformsPane } from './panes/PlatformsPane'
import { UpdatePane } from './panes/UpdatePane'
import { MaintenancePane } from './panes/MaintenancePane'
import { ResetPane } from './panes/ResetPane'
import './settings.css'

const ICONS: Record<SettingsIcon, ComponentType<{ size?: number }>> = {
  sliders: Sliders,
  library: Library,
  wave: Wave,
  desktopLyrics: DesktopLyrics,
  play: Play,
  volume: Volume,
  lyrics: Lyrics,
  compass: Compass,
  user: User,
  settings: Settings,
  list: List,
  download: Download,
  folder: Folder,
  album: Album,
  refresh: Refresh,
  trash: Trash
}

type PageState = ReturnType<typeof useSettingsPage>

/**
 * 二级页 → 内容。
 *
 * 一张表而不是一长串条件：加页时类型会要求这里补齐，忘了接面板编译就红。
 */
const PANES: Record<SettingsPageId, (page: PageState) => ReactNode> = {
  appearance: () => <AppearancePane />,
  home: () => <HomePane />,
  motion: () => <MotionPane />,
  overlay: (page) => <OverlayPane page={page} />,
  playback: () => <PlaybackPane />,
  quality: () => <QualityPane />,
  lyrics: (page) => <LyricsPane page={page} />,
  recommend: () => <RecommendPane />,
  party: () => <PartyPane />,
  general: (page) => <GeneralPane page={page} />,
  keys: () => <HotkeysPane />,
  downloads: (page) => <DownloadPane page={page} />,
  storage: (page) => <StoragePane page={page} />,
  platforms: () => <PlatformsPane />,
  update: (page) => <UpdatePane page={page} />,
  maintenance: (page) => <MaintenancePane page={page} />,
  reset: (page) => <ResetPane page={page} />
}

const ACTIVE_KEY = 'aurora.settings.page'

/** 记住上次看的二级页：从播放页进设置又回到「外观」很烦人。 */
function initialPage(): SettingsPageId {
  try {
    const saved = sessionStorage.getItem(ACTIVE_KEY)
    if (saved && SETTINGS_PAGES.some((page) => page.id === saved)) {
      return saved as SettingsPageId
    }
  } catch {
    // 隐私模式不给读，回默认页即可。
  }
  return 'appearance'
}

function rememberPage(id: SettingsPageId): void {
  try {
    sessionStorage.setItem(ACTIVE_KEY, id)
  } catch {
    // 记不住不影响这一程。
  }
}


/**
 * 设置页。
 *
 * 结构：左侧目录（返回 + 一级分组 + 二级页），右侧独立滚动的正文。
 * 一级分组只在目录里出现，页标题上方再标一次组名——不然「通用」和「维护」
 * 谁是谁的上层，又得靠猜。
 *
 * 这一页不画主窗口那条图标 Rail：设置是「进去做事再出来」的地方，全站导航在
 * 这里只会把目录挤成两条竖栏。返回键放在目录顶上，位置与其它页的返回一致。
 */
export function SettingsPage({ onBack }: { onBack: () => void }) {
  const page = useSettingsPage()
  const updateReady = useUpdate((state) => state.result?.state === 'available' && !state.noted)
  const [active, setActive] = useState<SettingsPageId>(initialPage)
  const def = settingsPage(active)
  const group = SETTINGS_GROUPS.find((item) => item.id === def.group)
  const render = PANES[active]

  useEffect(() => {
    rememberPage(active)
  }, [active])

  return (
    <div className="settings">
      <aside className="settings__side">
        <button className="settings__back" type="button" onClick={onBack} title="返回" aria-label="返回">
          <ChevronLeft size={16} />
          返回
        </button>

        <nav className="settings__nav" aria-label="设置目录">
          {SETTINGS_GROUPS.map((item) => (
            <div className="settings__group" key={item.id}>
              <p className="settings__group-title">{item.label}</p>
              {item.pages.map((entry) => {
                const Icon = ICONS[entry.icon]
                return (
                  <button
                    key={entry.id}
                    type="button"
                    className={'settings__nav-item' + (entry.id === active ? ' is-active' : '')}
                    data-page={entry.id}
                    aria-current={entry.id === active ? 'page' : undefined}
                    onClick={() => {
                      setActive(entry.id)
                      if (entry.id === 'update') useUpdate.getState().note()
                    }}
                  >
                    <Icon size={15} />
                    <span>{entry.label}</span>
                    {entry.id === 'update' && updateReady ? (
                      <span className="settings__nav-dot" aria-hidden="true" />
                    ) : null}
                  </button>
                )
              })}
            </div>
          ))}
        </nav>

        <p className="settings__side-foot">改动即时生效 · 自动保存</p>
      </aside>

      <div className="settings__scroll">
        <div className="settings__page">
          <header className="settings__head">
            <p className="settings__eyebrow">{group?.label ?? '设置'}</p>
            <h2 className="settings__title">{def.label}</h2>
          </header>

          {page.error ? <p className="settings__error">{page.error}</p> : null}

          <div className="settings__cards">{render(page)}</div>
        </div>
      </div>
    </div>
  )
}
