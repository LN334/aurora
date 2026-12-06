import { useView } from "../app/view";
import { SEARCH_TABS, useSearch } from "../features/search/store";
import { ArtWall } from "../ui/ArtWall";
import { Cover } from "../ui/Cover";
import { TrackList } from "../ui/TrackList";

const fmt = (n: number) => new Intl.NumberFormat("zh-CN").format(n);

export function SearchPage() {
  const q = useSearch((s) => s.q);
  const kind = useSearch((s) => s.kind);
  const setKind = useSearch((s) => s.setKind);
  const songs = useSearch((s) => s.songs);
  const artists = useSearch((s) => s.artists);
  const albums = useSearch((s) => s.albums);
  const loading = useSearch((s) => s.loading);
  const error = useSearch((s) => s.error);
  const openDetail = useView((s) => s.openDetail);

  if (!q) {
    return <p className="detail-hint page">在顶栏输入关键词后回车，结果会显示在这里。</p>;
  }

  const count = kind === "song" ? songs.length : kind === "artist" ? artists.length : albums.length;

  return (
    <div className="page">
      <div className="page-kicker">搜索</div>
      <div className="lib-head">
        <div>
          <h1 className="page-title">{q}</h1>
          <div className="lib-sub">{loading ? "正在搜索" : error ?? `${fmt(count)} 条结果`}</div>
        </div>
      </div>

      <div className="chips">
        {SEARCH_TABS.map((tab) => (
          <button
            key={tab.key}
            className={"chip" + (kind === tab.key ? " on" : "")}
            onClick={() => setKind(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {kind === "song" &&
        (songs.length > 0 ? (
          <TrackList tracks={songs} />
        ) : (
          <div className="lib-empty">{loading ? "正在搜索" : "暂无结果。"}</div>
        ))}

      {kind === "artist" &&
        (artists.length > 0 ? (
          <div className="artist-grid">
            {artists.map((a) => (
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
        ) : (
          <div className="lib-empty">{loading ? "正在搜索" : "暂无结果。"}</div>
        ))}

      {kind === "album" &&
        (albums.length > 0 ? (
          <ArtWall
            bare
            items={albums.map((a) => ({
              id: a.id,
              name: a.name,
              sub: a.artist,
              cover: a.cover,
              onOpen: () => openDetail({ kind: "album", id: a.id, name: a.name }),
            }))}
          />
        ) : (
          <div className="lib-empty">{loading ? "正在搜索" : "暂无结果。"}</div>
        ))}
    </div>
  );
}
