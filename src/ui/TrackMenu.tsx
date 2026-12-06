import { useEffect, useMemo, useState } from "react";
import { useCatalog } from "../features/catalog/store";
import { useDownloads } from "../features/downloads/store";
import type { Playlist, Track } from "../features/library/model";
import { usePlayer } from "../features/player/store";
import { Modal } from "./Modal";

interface TrackMenuProps {
  track: Track;
  x: number;
  y: number;
  onClose(): void;
}

/**
 * 歌曲右键菜单。只放当前真能做的动作：拿不到音源平台列表就不显示「加入歌单」，
 * 已在本机的曲目不显示「下载」，避免出现点了没反应的死项。
 */
export function TrackMenu({ track, x, y, onClose }: TrackMenuProps) {
  const rows = useDownloads((s) => s.rows);
  const step = useDownloads((s) => s.start);
  const init = useDownloads((s) => s.init);
  const playlists = useCatalog((s) => s.myPlaylists);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    init();
    useCatalog.getState().init();
  }, [init]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const row = rows.find((item) => item.key === track.id);
  /* 只有同一家平台的自建歌单能收这首歌：跨平台加歌上游不认。 */
  const targets = useMemo(
    () => playlists.filter((p) => p.owned && p.source === track.source && p.nativeId),
    [playlists, track.source],
  );

  const addTo = async (list: Playlist) => {
    if (!list.nativeId || busy) return;
    setBusy(true);
    try {
      const res = await window.aurora?.provider.call<boolean>(list.source, "playlistAdd", [
        list.nativeId,
        [track.nativeId],
      ]);
      usePlayer.getState().setNotice(
        res?.ok && res.data
          ? { text: "已加入「" + list.name + "」", tone: "info" }
          : { text: "加入歌单失败，请稍后重试", tone: "warn" },
      );
      setPicking(false);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const download = () => {
    if (!row) {
      step({
        id: track.id,
        provider: track.source,
        nativeId: track.nativeId ?? "",
        title: track.title,
        artist: track.artist,
      });
    } else if (row.state === "done") {
      void window.aurora?.download.reveal(row.key);
    } else if (row.state === "failed") {
      step({
        id: track.id,
        provider: track.source,
        nativeId: track.nativeId ?? "",
        title: track.title,
        artist: track.artist,
      });
    }
    onClose();
  };

  const copy = () => {
    const text = track.title + " - " + track.artist;
    void navigator.clipboard
      ?.writeText(text)
      .then(() => usePlayer.getState().setNotice({ text: "已复制歌名", tone: "info" }))
      .catch(() => usePlayer.getState().setNotice({ text: "复制失败", tone: "warn" }));
    onClose();
  };

  const left = Math.max(8, Math.min(x, window.innerWidth - 208));
  const top = Math.max(8, Math.min(y, window.innerHeight - 168));
  const label = !row
    ? "下载"
    : row.state === "done"
      ? "打开所在文件夹"
      : row.state === "failed"
        ? "重新下载"
        : "正在下载";

  return (
    <>
      <div
        className="menu-mask"
        onMouseDown={onClose}
        onContextMenu={(event) => {
          event.preventDefault();
          onClose();
        }}
      />
      <div className="ctx-menu" style={{ left, top }} role="menu">
        {track.source !== "local" && (
          <button className="ctx-item" disabled={!!row && row.state !== "failed" && row.state !== "done"} onClick={download}>
            {label}
          </button>
        )}
        {targets.length > 0 && (
          <button className="ctx-item" onClick={() => setPicking(true)}>
            加入歌单
          </button>
        )}
        <button className="ctx-item" onClick={copy}>
          复制歌名
        </button>
      </div>

      {picking && (
        <Modal
          title="加入歌单"
          onClose={() => {
            setPicking(false);
            onClose();
          }}
        >
          <div className="pick-list">
            {targets.map((p) => (
              <button key={p.id} className="pick-row" disabled={busy} onClick={() => void addTo(p)}>
                <span className="pick-name">{p.name}</span>
                <span className="pick-count">{p.count} 首</span>
              </button>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
