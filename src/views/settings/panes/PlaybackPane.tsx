import { usePlayer } from '../../../features/player/store'
import { Row, Rows, SettingsCard } from '../parts'

/**
 * 播放控制。
 *
 * 这一页只放「播放行为」本身。音源顺序与各平台音质在「音源与音质」，
 * 歌词来源在「歌词」——同一件事只在一个地方能改。
 */
export function PlaybackPane() {
  const crossfadeSec = usePlayer((state) => state.crossfadeSec)
  const setCrossfade = usePlayer((state) => state.setCrossfade)

  return (
    <>
      <SettingsCard title="切歌">
        <Rows>
          <Row
            label="交叉淡化"
            id="playback-crossfade"
            stack
          >
            <div className="settings__slider">
              <input
                type="range"
                min={0}
                max={6}
                step={0.5}
                value={crossfadeSec}
                aria-label="交叉淡化时长"
                onChange={(event) => setCrossfade(Number(event.target.value))}
              />
              <span className="settings__number">{crossfadeSec} 秒</span>
            </div>
          </Row>
        </Rows>
      </SettingsCard>

    </>
  )
}
