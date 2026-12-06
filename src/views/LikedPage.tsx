import { useMemo } from "react";
import { usePlatformLikes } from "../features/library/likes";
import { mergeTracks } from "../features/library/merge";
import { usePlayer } from "../features/player/store";
import { TrackList } from "../ui/TrackList";

const fmt = (n: number) => new Intl.NumberFormat("zh-CN").format(n);

export function LikedPage() {
  const local = usePlayer((s) => s.likes);
  const platform = usePlatformLikes((s) => s.tracks);
  const loading = usePlatformLikes((s) => s.loading);
  const tracks = useMemo(() => mergeTracks([...platform, ...local]), [platform, local]);

  return (
    <div className="page">
      <div className="page-kicker">音乐库</div>
      <div className="lib-head">
        <div>
          <h1 className="page-title">我喜欢的音乐</h1>
          <div className="lib-sub">
            {tracks.length > 0 ? `${fmt(tracks.length)} 首` : loading ? "正在加载" : "暂无喜欢的歌"}
          </div>
        </div>
      </div>

      {tracks.length > 0 ? (
        <TrackList tracks={tracks} />
      ) : (
        <div className="lib-empty">暂无收藏。可在播放条或列表点击红心添加。</div>
      )}
    </div>
  );
}
