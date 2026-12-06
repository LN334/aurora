import { usePlayer } from "../features/player/store";
import { TrackList } from "../ui/TrackList";

export function RecentPage() {
  const recent = usePlayer((s) => s.recent);

  return (
    <div className="page">
      <div className="page-kicker">音乐库</div>
      <div className="lib-head">
        <div>
          <h1 className="page-title">最近播放</h1>
          <div className="lib-sub">{recent.length > 0 ? `${recent.length} 首` : "暂无播放记录"}</div>
        </div>
      </div>
      {recent.length > 0 ? (
        <TrackList tracks={recent} />
      ) : (
        <div className="lib-empty">播放过的曲目将在此显示。</div>
      )}
    </div>
  );
}
