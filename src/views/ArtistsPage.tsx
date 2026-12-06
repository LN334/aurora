import { useEffect } from "react";
import { useView } from "../app/view";
import { useCatalog } from "../features/catalog/store";
import { mergeArtists } from "../features/library/merge";
import { Cover } from "../ui/Cover";

export function ArtistsPage() {
  const init = useCatalog((s) => s.init);
  const artists = useCatalog((s) => s.artists);
  const loading = useCatalog((s) => s.loading);
  const error = useCatalog((s) => s.error);
  const openDetail = useView((s) => s.openDetail);

  useEffect(() => {
    init();
  }, [init]);

  const rows = mergeArtists(artists);

  if (rows.length === 0) {
    return <p className="detail-hint page">{loading ? "正在加载歌手" : error ?? "歌手加载失败"}</p>;
  }

  return (
    <div className="page">
      <div className="page-kicker">音乐库</div>
      <div className="lib-head">
        <div>
          <h1 className="page-title">艺人</h1>
          <div className="lib-sub">{rows.length} 位</div>
        </div>
      </div>

      <div className="artist-grid">
        {rows.map((a) => (
          <button
            className="artist-card"
            key={a.id}
            onClick={() => openDetail({ kind: "artist", id: a.id, name: a.name })}
          >
            <Cover seed={a.name} src={a.cover} size={112} radius={56} />
            <span className="artist-name">{a.name}</span>
            <span className="artist-sub">
              {a.count > 0 ? a.count + " 首" : (a.albumCount ?? 0) + " 张专辑"}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
