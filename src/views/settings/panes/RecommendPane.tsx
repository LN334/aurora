import { SLOTS } from '../../../features/online/slots'
import { roamCandidates, setRoamPlatform, useRoamPlatforms } from '../../../features/player/roam-sources'
import { setPushSignedOnly, usePushSignedOnly } from '../../../features/settings/push-signed'
import { setOnboarded } from '../../../features/settings/onboarding'
import { Row, Rows, SettingsCard, Toggle } from '../parts'

/**
 * 推荐来源。
 *
 * 以前这份勾选只在漫游页顶上，离开那一页就找不到了；首页「今天听什么」又不受它
 * 管，等于同一件事有两个答案。现在统一搬到这里：这一页是唯一能改的地方，漫游轨
 * 上那排只照这里显示——能点的时候，用户会以为漫游另有第二套配置。
 *
 * 上半张表是「每块收多少」。这些数以前没地方看，于是关掉一家平台、首页少了一截，
 * 看起来像是坏了；现在摊开写：总数是定好的，勾选只决定由谁凑够。
 */
const SHELVES: { name: string; count: number }[] = [
  { name: '今日推荐', count: SLOTS.daily },
  { name: '推荐歌单', count: SLOTS.playlist },
  {
    name: '推荐专辑',
    count: SLOTS.album
  },
  {
    name: '新歌',
    count: SLOTS.fresh
  },
  { name: '漫游', count: SLOTS.roam }
]

export function RecommendPane() {
  const chosen = useRoamPlatforms()
  const signedOnly = usePushSignedOnly()
  const candidates = roamCandidates()
  /* 全关就等于把推荐整块关掉，首页会只剩空壳。留最后一家，它那一档开关是灰的。 */
  const lastOne = chosen.length <= 1

  return (
    <>
      <SettingsCard title="每块收多少">
        <Rows>
          {SHELVES.map((shelf, index) => (
            <Row
              key={shelf.name}
              label={shelf.name}
              id={index === 0 ? 'recommend-shelves' : undefined}
            >
              <span className="set-count">{shelf.count}</span>
            </Row>
          ))}
        </Rows>
      </SettingsCard>

      {candidates.length === 0 ? null : (
        <SettingsCard title="从哪几家要">
          <Rows>
            <Row
              label="只用我登录了的平台"
              id="recommend-signed"
            >
              <Toggle
                checked={signedOnly}
                onChange={setPushSignedOnly}
                label="只用我登录了的平台"
              />
            </Row>
            {candidates.map((item, index) => (
              <Row
                key={item.id}
                label={item.name}
                id={index === 0 ? 'recommend-roam' : undefined}
              >
                <Toggle
                  checked={chosen.includes(item.id)}
                  disabled={lastOne && chosen.includes(item.id)}
                  label={item.name}
                  onChange={(next) => setRoamPlatform(item.id, next)}
                />
              </Row>
            ))}
          </Rows>
        </SettingsCard>
      )}

      <SettingsCard title="第一次启动的那一遍">
        <Rows>
          <Row
            label="新手引导"
            id="recommend-onboarding"
          >
            <button className="btn btn--small" type="button" onClick={() => setOnboarded(false)}>
              重看一遍
            </button>
          </Row>
        </Rows>
      </SettingsCard>

    </>
  )
}
