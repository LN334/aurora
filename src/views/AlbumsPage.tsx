import { useEffect } from "react";
import { useView } from "../app/view";
import { useCatalog } from "../features/catalog/store";
import { mergeAlbums } from "../features/library/merge";
import { ArtWall } from "../ui/ArtWall";

export function AlbumsPage() {
  const init = useCatalog((s) => s.init);
  const albums = useCatalog((s) => s.albums);
  const loading = useCatalog((s) => s.loading);
  const error = useCatalog((s) => s.error);
  const openDetail = useView((s) => s.openDetail);

  useEffect(() => {
    init();
  }, [init]);

  const rows = mergeAlbums(albums);

  if (rows.length === 0) {
    return <p className="detail-hint page">{loading ? "正在加载专辑" : error ?? "专辑加载失败"}</p>;
  }

  return (
    <div className="page">
      <div className="page-kicker">音乐库</div>
      <div className="lib-head">
        <div>
          <h1 className="page-title">专辑</h1>
          <div className="lib-sub">{rows.length} 张</div>
        </div>
      </div>

      <ArtWall
        bare
        items={rows.map((a) => ({
          id: a.id,
          name: a.name,
          sub: a.artist,
          cover: a.cover,
          onOpen: () => openDetail({ kind: "album", id: a.id, name: a.name }),
        }))}
      />
    </div>
  );
}
