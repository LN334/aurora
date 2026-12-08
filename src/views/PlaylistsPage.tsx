import { useEffect, useMemo, useState } from "react";
import type { ProviderId } from "../bridge/env";
import { useView } from "../app/view";
import { useAccounts } from "../features/account/useAccounts";
import { useCatalog } from "../features/catalog/store";
import { mergePlaylists } from "../features/library/merge";
import { SOURCE_LABEL, type Playlist } from "../features/library/model";
import { usePlayer } from "../features/player/store";
import { useSettings } from "../features/settings/store";
import { ArtWall } from "../ui/ArtWall";
import { Modal } from "../ui/Modal";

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
  const refresh = useCatalog((s) => s.refresh);
  const openDetail = useView((s) => s.openDetail);
  const setView = useView((s) => s.setView);
  const { accounts } = useAccounts();

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<ProviderId | null>(null);
  const [targets, setTargets] = useState<ProviderId[]>([]);

  useEffect(() => {
    init();
  }, [init]);

  /* 能新建歌单的平台：能力由 adapter 声明，缺声明的平台不会出现在这里。 */
  useEffect(() => {
    const api = window.aurora?.provider;
    if (!api) return;
    void api.caps().then((all) => {
      const order = useSettings.getState().value.providerOrder;
      const rank = (id: string) => {
        const at = order.indexOf(id);
        return at < 0 ? 99 : at;
      };
      const list = all
        .filter((info) => info.enabled && info.capabilities.includes("playlistCreate"))
        .map((info) => info.id as ProviderId)
        .sort((a, b) => rank(a) - rank(b));
      setTargets(list);
      setTarget((prev) => prev ?? list[0] ?? null);
    });
  }, []);

  const rows = useMemo(() => mergePlaylists(playlists), [playlists]);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed || !target || busy) return;
    setBusy(true);
    try {
      const res = await window.aurora?.provider.call<Playlist | null>(target, "playlistCreate", [trimmed]);
      if (!res || !res.ok || !res.data) {
        const signed = accounts[target]?.loggedIn;
        usePlayer.getState().setNotice({
          text: signed ? "新建歌单失败，请稍后重试" : SOURCE_LABEL[target] + "需登录后创建歌单",
          tone: "warn",
        });
        return;
      }
      setName("");
      setCreating(false);
      refresh();
      usePlayer.getState().setNotice({ text: "歌单已创建", tone: "info" });
    } finally {
      setBusy(false);
    }
  };

  const newButton = (
    <button
      className="ghost-btn"
      data-act="playlist-new"
      disabled={targets.length === 0}
      onClick={() => setCreating(true)}
    >
      新建歌单
    </button>
  );

  const dialog = creating && target && (
    <Modal title="新建歌单" onClose={() => setCreating(false)}>
      {targets.length > 1 && (
        <div className="modal-chips">
          {targets.map((id) => (
            <button
              key={id}
              className={"chip" + (id === target ? " on" : "")}
              onClick={() => setTarget(id)}
            >
              {SOURCE_LABEL[id]}
            </button>
          ))}
        </div>
      )}
      <input
        className="modal-input"
        autoFocus
        maxLength={40}
        placeholder="歌单名称"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") void submit();
        }}
      />
      <div className="modal-acts">
        <button className="ghost-btn" onClick={() => setCreating(false)}>
          取消
        </button>
        <button className="modal-ok" data-act="playlist-create" disabled={!name.trim() || busy} onClick={() => void submit()}>
          {busy ? "正在创建" : "新建"}
        </button>
      </div>
    </Modal>
  );

  if (rows.length === 0) {
    const signed = Object.values(accounts).some((a) => a?.loggedIn);
    return (
      <div className="page">
        <div className="lib-void">
          <p className="lib-void-text">
            {loading ? "正在加载歌单" : error ? error : signed ? "暂无平台歌单。" : "登录后同步平台歌单。"}
          </p>
          {!loading && (
            <div className="lib-void-acts">
              {newButton}
              <button className="ghost-btn" onClick={() => setView("account")}>
                {signed ? "前往账号" : "去登录"}
              </button>
            </div>
          )}
        </div>
        {dialog}
      </div>
    );
  }

  const cards = (list: Playlist[]) =>
    list.map((p) => ({
      id: p.id,
      name: p.name,
      sub: [p.creator, p.count + " 首"].filter(Boolean).join(" · "),
      cover: p.cover,
      sources: p.sources ?? [p.source],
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
        {newButton}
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
      {dialog}
    </div>
  );
}
