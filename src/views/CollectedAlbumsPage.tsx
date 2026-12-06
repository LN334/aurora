import { ArtWall } from "../ui/ArtWall";
import { useCollectedAlbums } from "../features/library/collections";
import { useAccounts } from "../features/account/useAccounts";
import { useView } from "../app/view";

/**
 * 收藏专辑。
 *
 * 只放平台账号里收藏的专辑：收藏歌单在「歌单」，自己建的在那边也能分出来，
 * 本机专辑在「本机」。平台只是卡片上的一行来源色点，不按平台分段。
 */
export function CollectedAlbumsPage() {
  const collected = useCollectedAlbums();
  const { accounts } = useAccounts();
  const openDetail = useView((s) => s.openDetail);
  const setView = useView((s) => s.setView);

  if (collected.length === 0) {
    const signed = Object.values(accounts).some((a) => a?.loggedIn);
    return (
      <div className="page">
        <div className="lib-void">
          <p className="lib-void-text">
            {signed ? "暂无收藏专辑。" : "登录后同步平台收藏。"}
          </p>
          <button className="ghost-btn" onClick={() => setView("account")}>
            {signed ? "前往账号" : "去登录"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-kicker">音乐库</div>
      <div className="lib-head">
        <div>
          <h1 className="page-title">收藏专辑</h1>
          <div className="lib-sub">{collected.length} 张</div>
        </div>
      </div>

      <ArtWall
        bare
        items={collected.map((a) => ({
          id: a.id,
          name: a.name,
          sub: a.artist,
          cover: a.cover,
          sources: a.sources,
          onOpen: () => openDetail({ kind: "album", id: a.id, name: a.name }),
        }))}
      />
    </div>
  );
}
