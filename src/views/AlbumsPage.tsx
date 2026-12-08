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
  const setView = useView((s) => s.setView);

  useEffect(() => {
    init();
  }, [init]);

  const rows = mergeAlbums(albums);

  if (rows.length === 0) {
    return (
      <div className="page">
        <div className="lib-void">
          <p className="lib-void-text">
            {loading
              ? "正在加载收藏的专辑"
              : error
                ? error
                : "登录后同步收藏的专辑。四家平台收藏的同一张专辑会合并在这。"
            }
          </p>
          {!loading && !error ? (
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
      <ArtWall
        bare
        items={rows.map((a) => ({
          id: a.id,
          name: a.name,
          sub: a.artist,
          cover: a.cover,
          sources: a.sources ?? [a.source],
          onOpen: () => openDetail({ kind: "album", id: a.id, name: a.name }),
        }))}
      />
    </div>
  );
}
