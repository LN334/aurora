import { useEffect } from "react";
import { useView } from "../app/view";
import { useAccounts } from "../features/account/useAccounts";
import { useCatalog } from "../features/catalog/store";
import { mergePlaylists } from "../features/library/merge";
import type { Playlist } from "../features/library/model";
import { ArtWall } from "../ui/ArtWall";

/**
 * 平台歌单按归属分两档：自己建的与收藏来的。
 *
 * 各家的「自建」判定不同（网易云 subscribed、QQ subscribed、酷狗 list_create_userid、
 * 汽水 isOwned），都已由 adapter 归一到 `owned`，这里只负责分组与展示。
 */
export function PlaylistsPage() {
  const init = useCatalog((s) => s.init);
  const playlists = useCatalog((s) => s.myPlaylists);
  const loading = useCatalog((s) => s.loading);
  const error = useCatalog((s) => s.error);
  const openDetail = useView((s) => s.openDetail);
  const setView = useView((s) => s.setView);
  const { accounts } = useAccounts();

  useEffect(() => {
    init();
  }, [init]);

  const rows = mergePlaylists(playlists);

  if (rows.length === 0) {
    const signed = Object.values(accounts).some((a) => a?.loggedIn);
    return (
      <div className="page">
        <div className="lib-void">
          <p className="lib-void-text">
            {loading ? "正在加载歌单" : error ? error : signed ? "暂无平台歌单。" : "登录后同步平台歌单。"}
          </p>
          {!loading && (
            <button className="ghost-btn" onClick={() => setView("account")}>
              {signed ? "前往账号" : "去登录"}
            </button>
          )}
        </div>
      </div>
    );
  }

  const cards = (list: Playlist[]) =>
    list.map((p) => ({
      id: p.id,
      name: p.name,
      sub: p.creator ? p.creator + " · " + p.count + " 首" : p.count + " 首",
      cover: p.cover,
      sources: p.sources,
      onOpen: () => openDetail({ kind: "playlist", id: p.id, name: p.name }),
    }));

  const mine = rows.filter((p) => p.owned);
  const saved = rows.filter((p) => !p.owned);

  return (
    <div className="page">
      <div className="page-kicker">音乐库</div>
      <div className="lib-head">
        <div>
          <h1 className="page-title">歌单</h1>
          <div className="lib-sub">
            {rows.length} 张 · 我创建的 {mine.length} · 我收藏的 {saved.length}
          </div>
        </div>
      </div>

      {mine.length > 0 && (
        <section className="lib-section">
          <h2 className="section-title">我创建的</h2>
          <ArtWall bare items={cards(mine)} />
        </section>
      )}
      {saved.length > 0 && (
        <section className="lib-section">
          <h2 className="section-title">我收藏的</h2>
          <ArtWall bare items={cards(saved)} />
        </section>
      )}
    </div>
  );
}
