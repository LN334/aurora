import { usePlatformLikes } from "../features/library/likes";
import { useView } from "../app/view";
import { TrackList } from "../ui/TrackList";

/**
 * 喜欢页只放平台账号里的红心。
 *
 * 本机文件没有「喜欢」这件事——本地只有下载，所以下载过的歌不会出现在这里，
 * 本地那枚心标也不再混进来。数字与首页快捷卡、侧栏计数共用同一份平台账。
 * 页头与其它库页一致，直接进列表。
 */
export function LikedPage() {
  const tracks = usePlatformLikes((s) => s.tracks);
  const loading = usePlatformLikes((s) => s.loading);
  const setView = useView((s) => s.setView);

  if (tracks.length === 0) {
    return (
      <div className="page">
        <div className="lib-void">
          <p className="lib-void-text">
            {loading ? "正在加载喜欢的音乐" : "登录后同步平台收藏。四家平台收藏的歌曲会合并在这。"}
          </p>
          {!loading ? (
            <button className="btn" onClick={() => setView("account")}>
              去登录
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <TrackList tracks={tracks} />
    </div>
  );
}
