import { useDownloads } from '../../../features/downloads/store'
import type { useSettingsPage } from '../../../features/settings/store'
import type { DownloadFormat } from '../../../env'
import { Choice, Row, Rows, SettingsCard, Toggle } from '../parts'

const FORMATS: { value: DownloadFormat; label: string }[] = [
  { value: 'original', label: '原格式' },
  { value: 'mp3', label: 'MP3' },
  { value: 'flac', label: 'FLAC' },
  { value: 'm4a', label: 'M4A' }
]

const BITRATES = [128, 192, 256, 320]

/**
 * 下载。
 *
 * 三件事：存到哪、存成什么、用什么转。后两项对「原格式」无意义——原格式只是
 * 把平台给的字节搬下来，所以选中原格式时码率那行整行禁用，而不是假装它能生效。
 * 转码依赖 ffmpeg；没有就直说，只下原格式不受影响。
 *
 * 在线缓存不在这里：它属于「存储与清理」，跟磁盘占用放在一起。
 */
export function DownloadPane({ page }: { page: ReturnType<typeof useSettingsPage> }) {
  const prefs = useDownloads((state) => state.prefs)
  const setFormat = useDownloads((state) => state.setFormat)
  const setBitrate = useDownloads((state) => state.setBitrate)
  const pickDir = useDownloads((state) => state.pickDir)
  const openFolder = useDownloads((state) => state.openFolder)

  const format = prefs?.format ?? 'original'
  const bitrate = prefs?.bitrate ?? 256
  const losslessOrOriginal = format === 'original' || format === 'flac'

  return (
    <>
      <SettingsCard title="保存位置">
        <Rows>
          <Row
            label="保存到"
            id="download-dir"
            title={prefs?.effectiveDir}
          >
            <div className="dlp__dir">
              <span className="dlp__path" title={prefs?.effectiveDir}>
                {prefs?.effectiveDir ?? '读取中…'}
              </span>
              <button className="btn" type="button" onClick={() => void pickDir()}>
                更改
              </button>
              <button className="btn btn--ghost" type="button" onClick={() => void openFolder()}>
                打开
              </button>
            </div>
          </Row>
          <Row
            label="下完在文件夹里显示"
          >
            <Toggle
              checked={page.settings.openAfterDownload}
              disabled={page.busy}
              label="下完在文件夹里显示"
              onChange={(next) => void page.setOpenAfterDownload(next)}
            />
          </Row>
        </Rows>
      </SettingsCard>

      <SettingsCard title="格式">
        <Rows>
          <Row
            label="文件格式"
            id="download-format"
            stack
          >
            <Choice
              value={format}
              options={FORMATS.map((item) => ({ id: item.value, name: item.label }))}
              label="下载格式"
              onChange={(next) => void setFormat(next)}
            />
          </Row>
          <Row
            label="码率"
            id="download-bitrate"
            stack
          >
            <Choice
              value={String(bitrate)}
              options={BITRATES.map((value) => ({ id: String(value), name: value + 'k' }))}
              label="下载码率"
              disabled={losslessOrOriginal}
              onChange={(next) => void setBitrate(Number(next))}
            />
          </Row>
          <Row label="转码器">
            <span className={'dlp__badge' + (prefs?.ffmpeg ? ' is-ok' : '')}>
              {prefs?.ffmpeg ? '可用' : '未安装'}
            </span>
          </Row>
        </Rows>
      </SettingsCard>

    </>
  )
}
