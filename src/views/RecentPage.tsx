import { usePlayer } from "../features/player/store";
import { TrackList } from "../ui/TrackList";

export function RecentPage() {
  const recent = usePlayer((s) => s.recent);

  return (
    <div className="page">
      {recent.length > 0 ? (
        <TrackList tracks={recent} />
      ) : (
        <div className="lib-empty">暂无播放记录。</div>
      )}
    </div>
  );
}
