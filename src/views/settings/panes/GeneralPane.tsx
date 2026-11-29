import { useEffect, useState } from 'react'
import { bridge } from '../../../bridge'
import { readStartupPage, STARTUP_PAGES, writeStartupPage } from '../../../features/settings/startup-page'
import type { StartupPage } from '../../../features/settings/startup-page'
import { useSessionRestore, writeSessionRestore } from '../../../features/settings/session-restore'
import type { useSettingsPage } from '../../../features/settings/store'
import type { TrayClick } from '../../../env'
import { Choice, Row, Rows, SettingsCard, Toggle } from '../parts'

const CLOSE_OPTIONS = [
  { id: 'tray', name: '收进托盘' },
  { id: 'quit', name: '退出应用' }
]

const TRAY_OPTIONS: { id: TrayClick; name: string }[] = [
  { id: 'toggle', name: '显示 / 隐藏' },
  { id: 'show', name: '只显示' }
]

/**
 * 通用：启动、关窗、托盘、缩放。
 *
 * 这一页是「程序本身怎么运行」，不含播放与外观。启动页面存 localStorage（只决定
 * 渲染层的第一个路由），关窗与托盘由主进程兑现，缩放要主进程写 webContents。
 */
export function GeneralPane({ page }: { page: ReturnType<typeof useSettingsPage> }) {
  const { settings } = page
  const [startup, setStartup] = useState<StartupPage>(readStartupPage)
  const [zoomDraft, setZoomDraft] = useState<number | null>(null)
  const zoomPercent = zoomDraft ?? Math.round(settings.zoomFactor * 100)
  const restoreQueue = useSessionRestore()

  /* 主进程改了缩放（比如恢复默认）后，让草稿让回真值。 */
  useEffect(() => {
    setZoomDraft(null)
  }, [settings.zoomFactor])

  const commitZoom = (): void => {
    if (zoomPercent !== Math.round(settings.zoomFactor * 100)) {
      void page.setZoomFactor(zoomPercent / 100)
    }
  }

  return (
    <>
      <SettingsCard title="启动">
        <Rows>
          <Row
            label="启动时打开"
            id="general-startup"
          >
            <select
              className="settings__input"
              value={startup}
              aria-label="启动时打开"
              onChange={(event) => {
                const next = event.target.value as StartupPage
                setStartup(next)
                writeStartupPage(next)
              }}
            >
              {STARTUP_PAGES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Row>
          <Row label="开机自启" id="general-login">
            <Toggle
              checked={settings.launchAtLogin}
              label="开机自启"
              disabled={page.busy}
              onChange={(next) => void page.setLaunchAtLogin(next)}
            />
          </Row>
          <Row
            label="启动时恢复上次队列"
            id="general-restore"
          >
            <Toggle
              checked={restoreQueue}
              label="启动时恢复上次队列"
              onChange={(next) => writeSessionRestore(next)}
            />
          </Row>
        </Rows>
      </SettingsCard>

      <SettingsCard title="窗口与托盘">
        <Rows>
          <Row
            label="点关闭按钮时"
            id="general-close"
          >
            <Choice
              value={settings.closeToTray ? 'tray' : 'quit'}
              options={CLOSE_OPTIONS}
              label="点关闭按钮时"
              disabled={page.busy}
              onChange={(next) => void page.setCloseToTray(next === 'tray')}
            />
          </Row>
          <Row
            label="最小化到托盘"
            id="general-minimize"
          >
            <Toggle
              checked={settings.minimizeToTray}
              label="最小化到托盘"
              disabled={page.busy}
              onChange={(next) => void page.setMinimizeToTray(next)}
            />
          </Row>
          <Row
            label="点一下托盘图标"
            id="general-tray"
          >
            <Choice
              value={settings.trayClick}
              options={TRAY_OPTIONS}
              label="点一下托盘图标"
              disabled={page.busy}
              onChange={(next) => void page.setTrayClick(next)}
            />
          </Row>
          <Row label="窗口显示" id="general-fullscreen">
            <button className="btn" onClick={() => void bridge.window.toggleFullscreen()}>
              切换全屏
            </button>
          </Row>
        </Rows>
      </SettingsCard>

      <SettingsCard title="性能">
        <Rows>
          <Row
            label="放歌时阻止系统休眠"
            id="general-sleep"
          >
            <Toggle
              checked={settings.preventSleepWhilePlaying}
              label="放歌时阻止系统休眠"
              disabled={page.busy}
              onChange={(next) => void page.setPreventSleep(next)}
            />
          </Row>
          <Row
            label="界面缩放"
            id="general-zoom"
            stack
          >
            <div className="settings__slider">
              <input
                type="range"
                min={50}
                max={150}
                step={5}
                value={zoomPercent}
                aria-label="界面缩放"
                onChange={(event) => setZoomDraft(Number(event.target.value))}
                onPointerUp={commitZoom}
                onKeyUp={commitZoom}
              />
              <span className="settings__number">{zoomPercent}%</span>
            </div>
          </Row>
        </Rows>
      </SettingsCard>

    </>
  )
}
