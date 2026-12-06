import { useEffect, useState } from "react";
import { Icon } from "../ui/Icon";
import { AuroraMark } from "../ui/AuroraMark";
import { SEARCH_TABS, useSearch } from "../features/search/store";
import { useView } from "./view";
import { usePlayer } from "../features/player/store";
import { SOURCE_COLOR, SOURCE_LABEL, fmtDuration } from "../features/library/model";

const win = window.aurora?.window;

export function Topbar() {
  const [input, setInput] = useState("");
  const q = useSearch((s) => s.q);
  const open = useSearch((s) => s.open);
  const loading = useSearch((s) => s.loading);
  const songs = useSearch((s) => s.songs);
  const artists = useSearch((s) => s.artists);
  const albums = useSearch((s) => s.albums);
  const kind = useSearch((s) => s.kind);
  const setKind = useSearch((s) => s.setKind);
  const error = useSearch((s) => s.error);
  const setQ = useSearch((s) => s.setQ);
  const close = useSearch((s) => s.close);
  const clear = useSearch((s) => s.clear);
  const playTrack = usePlayer((s) => s.playTrack);
  const openDetail = useView((s) => s.openDetail);
  const setView = useView((s) => s.setView);
  const back = useView((s) => s.back);
  const forward = useView((s) => s.forward);
  const canBack = useView((s) => s.past.length > 0);
  const canForward = useView((s) => s.future.length > 0);

  // 输入防抖，别每个按键都打一次上游
  useEffect(() => {
    const t = setTimeout(() => setQ(input.trim()), 300);
    return () => clearTimeout(t);
  }, [input, setQ]);

  const showPanel = open && q.length > 0;

  return (
    <header className="topbar drag">
      <div className="top-brand">
        <AuroraMark size={19} />
        <span className="brand-name">Aurora</span>
      </div>

      <div className="nav-btns no-drag">
        <button
          className="icon-btn"
          data-act="back"
          aria-label="后退"
          disabled={!canBack}
          onClick={back}
        >
          <Icon name="left" size={17} />
        </button>
        <button
          className="icon-btn"
          data-act="forward"
          aria-label="前进"
          disabled={!canForward}
          onClick={forward}
        >
          <Icon name="right" size={17} />
        </button>
      </div>

      <div className="search-wrap no-drag">
        <label className="search">
          <Icon name="search" size={15} />
          <input
            placeholder="搜索歌曲、歌手、专辑"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onFocus={() => input.trim() && setQ(input.trim())}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setInput("");
                clear();
                return;
              }
              // 回车直接放第一首；省得再挪鼠标
              if (e.key === "Enter" && songs.length > 0) {
                e.preventDefault();
                playTrack(songs[0]);
                setInput("");
                clear();
              }
            }}
          />
        </label>

        {showPanel && (
          <>
            <div className="search-backdrop" onClick={close} />
            <div className="search-pop">
              <div className="sp-tabs">
                {SEARCH_TABS.map((tab) => (
                  <button
                    key={tab.key}
                    className={"sp-tab" + (kind === tab.key ? " on" : "")}
                    data-tab={tab.key}
                    onClick={() => setKind(tab.key)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {loading && <div className="sp-note">搜索中…</div>}
              {!loading && error && <div className="sp-note">{error}</div>}

              {!loading &&
                kind === "song" &&
                songs.map((t) => (
                  <button
                    key={t.id}
                    className="sp-row"
                    onClick={() => {
                      playTrack(t);
                      setInput("");
                      clear();
                    }}
                  >
                    <span className="sp-cover">
                      {t.cover ? <img src={t.cover} alt="" /> : <span className="sp-cover-fallback" />}
                    </span>
                    <span className="sp-main">
                      <span className="sp-title">{t.title}</span>
                      <span className="sp-artist">{t.artist}</span>
                    </span>
                    <span className="sp-src">
                      {(t.sources ?? [t.source]).map((x) => (
                        <span className="src-tag" key={x}>
                          <span className="src-dot" style={{ background: SOURCE_COLOR[x] }} />
                          {SOURCE_LABEL[x]}
                        </span>
                      ))}
                    </span>
                    <span className="sp-dur">{fmtDuration(t.duration)}</span>
                  </button>
                ))}

              {!loading &&
                kind === "artist" &&
                artists.map((a) => (
                  <button
                    key={a.id}
                    className="sp-row"
                    onClick={() => {
                      openDetail({ kind: "artist", id: a.id, name: a.name });
                      setInput("");
                      clear();
                    }}
                  >
                    <span className="sp-cover round">
                      {a.cover ? <img src={a.cover} alt="" /> : <span className="sp-cover-fallback" />}
                    </span>
                    <span className="sp-main">
                      <span className="sp-title">{a.name}</span>
                      <span className="sp-artist">
                        {a.count > 0 ? a.count + " 首" : "歌手"}
                        {a.albumCount ? " · " + a.albumCount + " 张专辑" : ""}
                      </span>
                    </span>
                    <span className="sp-src">
                      {(a.sources ?? [a.source]).map((x) => (
                        <span className="src-tag" key={x}>
                          <span className="src-dot" style={{ background: SOURCE_COLOR[x] }} />
                          {SOURCE_LABEL[x]}
                        </span>
                      ))}
                    </span>
                  </button>
                ))}

              {!loading &&
                kind === "album" &&
                albums.map((a) => (
                  <button
                    key={a.id}
                    className="sp-row"
                    onClick={() => {
                      openDetail({ kind: "album", id: a.id, name: a.name });
                      setInput("");
                      clear();
                    }}
                  >
                    <span className="sp-cover">
                      {a.cover ? <img src={a.cover} alt="" /> : <span className="sp-cover-fallback" />}
                    </span>
                    <span className="sp-main">
                      <span className="sp-title">{a.name}</span>
                      <span className="sp-artist">
                        {a.artist}
                        {a.year && a.year > 1900 ? " · " + a.year : ""}
                      </span>
                    </span>
                    <span className="sp-src">
                      {(a.sources ?? [a.source]).map((x) => (
                        <span className="src-tag" key={x}>
                          <span className="src-dot" style={{ background: SOURCE_COLOR[x] }} />
                          {SOURCE_LABEL[x]}
                        </span>
                      ))}
                    </span>
                  </button>
                ))}

              {!loading && !error && (
                <button
                  className="sp-more"
                  onClick={() => {
                    setView("search");
                    close();
                  }}
                >
                  查看全部结果
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <div className="topbar-right no-drag">
        <button className="icon-btn" aria-label="最小化" onClick={() => win?.minimize()}>
          <Icon name="minimize" size={15} />
        </button>
        <button className="icon-btn" aria-label="最大化" onClick={() => win?.toggleMaximize()}>
          <Icon name="maximize" size={13} />
        </button>
        <button className="icon-btn" aria-label="关闭" onClick={() => win?.close()}>
          <Icon name="close" size={15} />
        </button>
      </div>
    </header>
  );
}
