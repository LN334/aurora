import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { Icon } from "../ui/Icon";
import { SEARCH_TABS, useSearch } from "../features/search/store";
import { clearHistory, loadHistory, push, saveHistory } from "../features/search/history";
import { step } from "../features/search/nav";
import { useView } from "./view";
import { usePlayer } from "../features/player/store";
import { fmtDuration } from "../features/library/model";
import { ProviderLogos } from "../ui/ProviderLogo";
import { sizedCover } from "../ui/coverUrl";
import { useChrome } from "./chrome";

/**
 * 搜索浮层。Ctrl K 或侧栏「搜索」唤出，居中一块面板。
 *
 * 放在顶栏里的时候，每次搜点东西都得先把收起的顶栏请下来，还要等滑完再把光标塞进输入框；
 * 抽成浮层之后顶栏回归标题栏本职，搜索也不必跟窗口顶边抢那 56px。
 */
export function SearchPalette() {
  const open = useChrome((s) => s.searchOpen);
  const closeSearch = useChrome((s) => s.closeSearch);

  const [input, setInput] = useState("");
  const [history, setHistory] = useState<string[]>(() => loadHistory());
  const inputRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const q = useSearch((s) => s.q);
  const loading = useSearch((s) => s.loading);
  const error = useSearch((s) => s.error);
  const songs = useSearch((s) => s.songs);
  const artists = useSearch((s) => s.artists);
  const albums = useSearch((s) => s.albums);
  const kind = useSearch((s) => s.kind);
  const setKind = useSearch((s) => s.setKind);
  const setQ = useSearch((s) => s.setQ);
  const clear = useSearch((s) => s.clear);
  const playTrack = usePlayer((s) => s.playTrack);
  const openDetail = useView((s) => s.openDetail);
  const setView = useView((s) => s.setView);

  /* 每次打开都是白板：上一次的词不留在框里，历史另有一条条可点。 */
  useEffect(() => {
    if (!open) return;
    setInput("");
    clear();
    setHistory(loadHistory());
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, [open, clear]);

  /* 输入防抖，别每个按键都打一次上游。 */
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => setQ(input.trim()), 300);
    return () => window.clearTimeout(t);
  }, [input, setQ, open]);

  /* 一次成功搜索记一条历史；输入过程中的中间态不记。 */
  useEffect(() => {
    if (!open || loading || !q) return;
    if (songs.length + artists.length + albums.length === 0) return;
    const next = push(loadHistory(), q);
    saveHistory(next);
    setHistory((prev) => (prev[0] === next[0] && prev.length === next.length ? prev : next));
  }, [open, loading, q, songs.length, artists.length, albums.length]);

  if (!open) return null;

  const dismiss = () => {
    setInput("");
    clear();
    closeSearch();
  };

  const pick = () => {
    setInput("");
    clear();
    closeSearch();
  };

  /**
   * 上下键在结果行之间挪焦点。行是 button，聚焦后回车即原生 click，
   * 所以这里不必自己再处理回车（只有输入框里的回车要「放第一首」）。
   */
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      dismiss();
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const rows = bodyRef.current?.querySelectorAll<HTMLButtonElement>(".sp-row");
      if (!rows || rows.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      const list = Array.from(rows);
      const at = list.indexOf(document.activeElement as HTMLButtonElement);
      const next = step(at, e.key === "ArrowDown" ? 1 : -1, list.length);
      list[next]?.focus();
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
    pick();
  };

  const showHistory = input.trim().length === 0 && history.length > 0;
  const showResults = q.length > 0;

  return (
    <>
      <div className="search-palette-backdrop" onMouseDown={dismiss} />
      <div className="search-palette" role="dialog" aria-label="搜索" onKeyDown={onKey}>
        <div className="sp-head">
          <Icon name="search" size={18} />
          <input
            ref={inputRef}
            placeholder="搜索歌曲、歌手、专辑"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <span className="sp-esc">Esc</span>
        </div>

        <div className="sp-body" ref={bodyRef}>
          {showHistory && (
            <div className="sp-history">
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
                    inputRef.current?.focus();
                  }}
                >
                  <Icon name="search" size={13} />
                  <span className="sp-h-word">{word}</span>
                </button>
              ))}
            </div>
          )}

          {showResults && (
            <>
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
                      pick();
                    }}
                  >
                    <span className="sp-cover">
                      {t.cover ? <img src={sizedCover(t.cover, 96) ?? t.cover} alt="" /> : <span className="sp-cover-fallback" />}
                    </span>
                    <span className="sp-main">
                      <span className="sp-title">{t.title}</span>
                      <span className="sp-artist">{t.artist}</span>
                    </span>
                    <span className="sp-src">
                      <ProviderLogos ids={t.sources ?? [t.source]} size={12} />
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
                      pick();
                    }}
                  >
                    <span className="sp-cover round">
                      {a.cover ? <img src={sizedCover(a.cover, 96) ?? a.cover} alt="" /> : <span className="sp-cover-fallback" />}
                    </span>
                    <span className="sp-main">
                      <span className="sp-title">{a.name}</span>
                      <span className="sp-artist">
                        {a.count > 0 ? a.count + " 首" : "歌手"}
                        {a.albumCount ? " · " + a.albumCount + " 张专辑" : ""}
                      </span>
                    </span>
                    <span className="sp-src">
                      <ProviderLogos ids={a.sources ?? [a.source]} size={12} />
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
                      pick();
                    }}
                  >
                    <span className="sp-cover">
                      {a.cover ? <img src={sizedCover(a.cover, 96) ?? a.cover} alt="" /> : <span className="sp-cover-fallback" />}
                    </span>
                    <span className="sp-main">
                      <span className="sp-title">{a.name}</span>
                      <span className="sp-artist">
                        {a.artist}
                        {a.year && a.year > 1900 ? " · " + a.year : ""}
                      </span>
                    </span>
                    <span className="sp-src">
                      <ProviderLogos ids={a.sources ?? [a.source]} size={12} />
                    </span>
                  </button>
                ))}

              {!loading && !error && (
                <button
                  className="sp-more"
                  onClick={() => {
                    setView("search");
                    closeSearch();
                  }}
                >
                  查看全部结果
                </button>
              )}
            </>
          )}

          {!showHistory && !showResults && (
            <div className="sp-note sp-blank">输入歌名、歌手或专辑，回车播放第一首。</div>
          )}
        </div>

        <div className="sp-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> 选择
          </span>
          <span>
            <kbd>Enter</kbd> 播放
          </span>
          <span>
            <kbd>Ctrl K</kbd> 关闭
          </span>
        </div>
      </div>
    </>
  );
}
