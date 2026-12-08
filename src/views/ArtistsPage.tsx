import { useEffect } from "react";
import { useView } from "../app/view";
import { useCatalog } from "../features/catalog/store";
import { mergeArtists } from "../features/library/merge";
import { Cover } from "../ui/Cover";
import { ProviderTags } from "../ui/ProviderLogo";

export function ArtistsPage() {
  const init = useCatalog((s) => s.init);
  const artists = useCatalog((s) => s.artists);
  const loading = useCatalog((s) => s.loading);
  const error = useCatalog((s) => s.error);
  const openDetail = useView((s) => s.openDetail);
  const setView = useView((s) => s.setView);

  useEffect(() => {
    init();
  }, [init]);

  const rows = mergeArtists(artists);

  if (rows.length === 0) {
    return (
      <div className="page">
        <div className="lib-void">
          <p className="lib-void-text">
            {loading
              ? "正在加载关注的艺人"
              : error
                ? error
                : "登录后同步关注的艺人。四家平台关注的歌手会合并在这。"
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
            <ProviderTags ids={a.sources ?? [a.source]} />
          </button>
        ))}
      </div>
    </div>
  );
}
