import { sourceLabelById } from '../features/online/registry'

/**
 * 一个平台标记：一枚色点 + 平台简称。
 *
 * 全站只有这一种写法。以前同一个「哪家」有四种长相：封面左下角一枚胶囊写着
 * 「酷狗音乐」，专辑行一斜杠行写着「网易云音乐 / QQ 音乐」，收藏页与关注页只有
 * 一颗没有名字的点，歌曲行却是「点 + 酷狗」。名字长短还不一样——胶囊写长名、
 * 徽章写短名，同一张页面里两种叫法。现在统一到「色点 + 简称」：色点给一眼扫过
 * 的锚，简称给读得清的字，长短名只在需要全称的地方（账号页、设置）出现。
 *
 * 颜色也不在这里逐条写：`.src-marks__dot` 读 `--src-dot`，值由 `data-src`
 * 上的调色板给出（见 shell.css），所以换平台只改一处。
 */
export interface SourceMark {
  /** provider id，或一个本地文件用的 `'local'`。同时是 CSS 里的调色键。 */
  id: string
  /** 覆盖简称。默认走 registry，保证图标与文案同源。 */
  label?: string
}

interface SourceMarksProps {
  /**
   * 这一格属于哪几家。顺序就是显示顺序：主平台在前，别家按优先级跟。
   * 重复 id 只留第一次出现的那枚——合并后的行不该同一家出现两次。
   */
  sources: readonly (string | SourceMark)[]
  /** `pill` 压在封面上（半透明底，读字优先）；`inline` 跟在文字行里。 */
  variant?: 'inline' | 'pill'
  className?: string
}

export function SourceMarks({ sources, variant = 'inline', className }: SourceMarksProps) {
  const seen = new Set<string>()
  const marks: SourceMark[] = []
  for (const raw of sources) {
    const mark = typeof raw === 'string' ? { id: raw } : raw
    if (!mark.id || seen.has(mark.id)) continue
    seen.add(mark.id)
    marks.push(mark)
  }
  if (marks.length === 0) return null

  return (
    <span className={'src-marks' + (variant === 'pill' ? ' src-marks--pill' : '') + (className ? ' ' + className : '')}>
      {marks.map((mark) => (
        <span className="src-marks__item" key={mark.id} data-src={mark.id}>
          <i className="src-marks__dot" aria-hidden="true" />
          {mark.label ?? sourceLabelById(mark.id)}
        </span>
      ))}
    </span>
  )
}
