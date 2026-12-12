/**
 * 歌曲列表的加载骨架。
 *
 * 行高、封面尺寸、左右留白都照抄 .track-row 那一套（56px 一行），
 * 数据回来换成真列表时高度不变，页面不跳。
 * 首页「最近新歌」和喜欢页共用这一份，别再各写一套尺寸。
 */
export function TrackSkeleton({ rows = 12 }: { rows?: number }) {
  return (
    <div className="tracks is-skeleton" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div className="track-sk-row" key={i}>
          <span className="sk sk-cover" />
          <span className="sk sk-line" />
          <span className="sk sk-line short" />
        </div>
      ))}
    </div>
  );
}
