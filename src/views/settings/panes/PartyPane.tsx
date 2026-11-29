import { useState } from 'react'
import { Row, Rows, SettingsCard, Toggle } from '../parts'

/**
 * 一起听：房主侧那几项配置。
 *
 * 这里只放「程序自己决定不了」的东西：房间端口固定成多少、frpc 是哪一份；另外
 * 把两件容易找不到下落的事挂在眼前——密钥填过没有、当前选的是哪条隧道。它们
 * 的编辑入口只有一个（樱花隧道页），这里只显示状态加一个跳过去的按钮：同一个
 * 东西留两个输入框，用户永远会怀疑哪个才算数。
 */

function useStored(key: string): [string, (next: string) => void] {
  const [value, setValue] = useState(() => localStorage.getItem(key) ?? '')
  const write = (next: string): void => {
    setValue(next)
    if (next.trim()) localStorage.setItem(key, next.trim())
    else localStorage.removeItem(key)
  }
  return [value, write]
}

export function PartyPane() {
  const [port, setPort] = useStored('aurora.party.port')
  /* 下面三项都由樱花隧道页写，这里只读。 */
  const [frpc] = useStored('aurora.party.frpc')
  const [token] = useStored('aurora.party.token')
  const [tunnelId] = useStored('aurora.party.tunnel')
  /* 进房间时才用到：转发决定客人能不能只听房主的流。名字不在这里设——它就是档案名。 */
  const [relay, setRelay] = useStored('aurora.party.relay')

  const openTunnels = (): void => {
    window.location.hash = '#sakura'
  }

  return (
    <>
      <SettingsCard title="房间">
        <Rows>
          <Row
            label="替房间转发音频"
            id="party-relay"
          >
            <Toggle
              checked={relay !== '0'}
              label="默认替房间转发音频"
              onChange={(next) => setRelay(next ? '1' : '0')}
            />
          </Row>
          <Row
            label="房间端口"
            id="party-port"
          >
            <input
              className="settings__input"
              value={port}
              inputMode="numeric"
              placeholder="留空则随机"
              aria-label="房间端口"
              onChange={(event) => setPort(event.target.value.replace(/[^0-9]/g, '').slice(0, 5))}
            />
          </Row>
        </Rows>
      </SettingsCard>

      <SettingsCard title="隧道">
        <Rows>
          <Row label="樱花 frpc" title={frpc || undefined}>
            <input
              className="settings__input settings__input--wide"
              value={frpc}
              readOnly
              placeholder="还没找到"
              aria-label="frpc 路径"
            />
          </Row>
          <Row
            label="访问密钥"
            id="party-token"
          >
            <span className="set-count">{token ? '已配置' : '还没填'}</span>
            <button className="btn btn--small" type="button" onClick={openTunnels}>
              去樱花隧道页
            </button>
          </Row>
          <Row label="当前隧道">
            <span className="set-count">{tunnelId ? '#' + tunnelId : '还没选'}</span>
            <button className="btn btn--small" type="button" onClick={openTunnels}>
              挑一条
            </button>
          </Row>
        </Rows>
      </SettingsCard>

    </>
  )
}
