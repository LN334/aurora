import { useEffect, useMemo, useState } from "react";
import { Icon } from "../ui/Icon";
import { TrackList } from "../ui/TrackList";
import { useLocal } from "../features/local/store";

function folderName(p: string): string {
  const parts = p.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? p;
}

export function LocalPage() {
  const { dirs, tracks, counts, loading, error, init, addDir, removeDir, rescan } = useLocal();
  const [active, setActive] = useState<string>("all");

  useEffect(() => {
    void init();
  }, [init]);

  /* 选中的目录被移除后回落到「全部」。 */
  const picked = active !== "all" && dirs.includes(active) ? active : "all";
  const list = useMemo(
    () => (picked === "all" ? tracks : tracks.filter((t) => t.nativeId && dirOf(t.nativeId) === picked)),
    [picked, tracks],
  );

  return (
    <div className="page">
      <div className="page-kicker">音乐库</div>
      <h1 className="page-title">本机</h1>

      <div className="local-top">
        <span className="local-stat">
          {tracks.length} 首 · {dirs.length} 个文件夹
        </span>
        <span className="local-acts">
          <button className="ghost-btn" onClick={() => void rescan()} disabled={loading || dirs.length === 0}>
            重新扫描
          </button>
          <button className="ghost-btn" onClick={() => void addDir()} disabled={loading}>
            {loading ? "正在扫描" : "添加文件夹"}
          </button>
        </span>
      </div>

      {error && <p className="local-error">{error}</p>}

      {tracks.length === 0 ? (
        <p className="lib-empty">
          {loading ? "正在扫描文件夹，曲目较多时耗时较长。" : "暂无本机音乐。"}
        </p>
      ) : (
        <div className="local-wrap">
          <div className="local-dirs">
            <button className={"local-dir" + (picked === "all" ? " on" : "")} onClick={() => setActive("all")}>
              <Icon name="folder" size={15} />
              <span className="local-dir-name">全部</span>
              <span className="local-dir-count">{tracks.length}</span>
            </button>
            {dirs.map((dir) => (
              <div key={dir} className={"local-dir" + (picked === dir ? " on" : "")}>
                <button className="local-dir-pick" data-dir={folderName(dir)} onClick={() => setActive(dir)}>
                  <Icon name="folder" size={15} />
                  <span className="local-dir-name" title={dir}>
                    {folderName(dir)}
                  </span>
                  <span className="local-dir-count">{counts[dir] ?? 0}</span>
                </button>
                <button className="local-dir-remove" aria-label="移除这个文件夹" onClick={() => void removeDir(dir)}>
                  ×
                </button>
              </div>
            ))}
          </div>
          <div className="local-list">
            <TrackList tracks={list} />
          </div>
        </div>
      )}
    </div>
  );
}

/** nativeId 是绝对路径，归属目录由它前缀反推。 */
function dirOf(nativeId: string): string {
  return useLocal.getState().dirs.find((d) => nativeId.startsWith(d)) ?? "";
}
