import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { Icon } from "../ui/Icon";
import { AuroraMark } from "../ui/AuroraMark";
import { SEARCH_TABS, useSearch } from "../features/search/store";
import { clearHistory, loadHistory, push, saveHistory } from "../features/search/history";
import { step } from "../features/search/nav";
import { useView } from "./view";
import { usePlayer } from "../features/player/store";
import { SOURCE_COLOR, SOURCE_LABEL, fmtDuration } from "../features/library/model";

const win = window.aurora?.window;

export function Topbar() {
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<string[]>(() => loadHistory());
  const [focused, setFocused] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);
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
  /* 空输入且输入框聚焦时给历史，填上一个词后就让位给结果 */
  const showHistory = focused && input.trim().length === 0 && history.length > 0;

  /* 一次成功搜索记一条历史；输入过程中的中间态不记。 */
  useEffect(() => {
    if (loading || !q) return;
    if (songs.length + artists.length + albums.length === 0) return;
    const next = push(loadHistory(), q);
    saveHistory(next);
    setHistory((prev) => (prev[0] === next[0] && prev.length === next.length ? prev : next));
  }, [loading, q, songs.length, artists.length, albums.length]);

  /**
   * 上下键在结果行之间挪焦点。行是 button，聚焦后回车即原生 click，
   * 所以这里不必自己再处理回车（只有输入框里的回车要「放第一首」）。
   */
  const onSearchKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const rows = popRef.current?.querySelectorAll<HTMLButtonElement>(".sp-row");
      if (!rows || rows.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      const list = Array.from(rows);
      const at = list.indexOf(document.activeElement as HTMLButtonElement);
      const next = step(at, e.key === "ArrowDown" ? 1 : -1, list.length);
      list[next]?.focus();
      return;
    }
    if (e.key === "Escape") {
      setInput("");
      clear();
      (document.activeElement as HTMLElement | null)?.blur();
      return;
    }
    /* 输入框里的回车放「当前这一栏」的第一条，而不是永远放歌。 */
    if (e.key !== "Enter" || (e.target as HTMLElement).tagName !== "INPUT") return;
    if (kind === "song" && songs[0]) {
      e.preventDefault();
      playTrack(songs[0]);
    } else if (kind === "artist" && artists[0]) {
      e.preventDefault();
      openDetail({ kind: "artist", id: artists[0].id, name: artists[0].name });
    } else if (kind === "album" && albums[0]) {
      e.preventDefault();
      openDetail({ kind: "album", id: albums[0].id, name: albums[0].name });
    } else {
      return;
    }
    setInput("");
    clear();
  };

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

      <div className="search-wrap no-drag" onKeyDown={onSearchKey}>
        <label className="search">
          <Icon name="search" size={15} />
          <input
            placeholder="搜索歌曲、歌手、专辑"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onFocus={() => {
              setFocused(true);
              if (input.trim()) setQ(input.trim());
            }}
            onBlur={() => setFocused(false)}
          />
        </label>

        {showHistory && (
          <>
            <div className="search-backdrop" onClick={() => setFocused(false)} />
            <div className="search-pop sp-history">
              <div className="sp-h-head">
                <span>最近搜索</span>
                <button
                  className="sp-h-clear"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    clearHistory();
                    setHistory([]);
                  }}
                >
                  清空
                </button>
              </div>
              {history.map((word) => (
                <button
                  key={word}
                  className="sp-h-item"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setInput(word);
                    setQ(word);
                  }}
                >
                  <Icon name="search" size={13} />
                  <span className="sp-h-word">{word}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {showPanel && (
          <>
            <div className="search-backdrop" onClick={close} />
            <div className="search-pop" ref={popRef}>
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
