import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Cover, coverHue } from "../ui/Cover";
import { Icon } from "../ui/Icon";
import { fmtDuration } from "../features/library/model";
import { ProviderLogos } from "../ui/ProviderLogo";
import { usePlayer } from "../features/player/store";
import { locateLine, useLyrics, wordProgress } from "../features/player/lyrics";
import { useView } from "../app/view";
import { useSettings } from "../features/settings/store";
import { QueuePanel } from "../app/QueuePanel";
import { useCommentPanel } from "../app/commentPanel";

/** 一行歌词的高度，位移与裁剪都按这一个数算，错一个像素就会歪。 */
const LINE_H = 60;

/** 手动翻走歌词后停多久自己回到正在唱。 */
const PIN_BACK_MS = 6000;

export function NowPage() {
  const track = usePlayer((s) => s.track);
  const progress = usePlayer((s) => s.progress);
  const playing = usePlayer((s) => s.playing);
  const roaming = usePlayer((s) => s.roaming);
  const back = useView((s) => s.back);
  const openDetail = useView((s) => s.openDetail);
  const like = usePlayer((s) => s.like);
  const skip = usePlayer((s) => s.skip);
  const seek = usePlayer((s) => s.seek);
  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  const prev = usePlayer((s) => s.prev);
  const shuffle = usePlayer((s) => s.shuffle);
  const toggleShuffle = usePlayer((s) => s.toggleShuffle);
  const repeat = usePlayer((s) => s.repeat);
  const cycleRepeat = usePlayer((s) => s.cycleRepeat);
  const rate = usePlayer((s) => s.rate);
  const cycleRate = usePlayer((s) => s.cycleRate);
  const muted = usePlayer((s) => s.muted);
  const toggleMute = usePlayer((s) => s.toggleMute);
  const liked = usePlayer((s) => s.likes.some((t) => t.id === track.id));
  const volume = useSettings((s) => s.value.volume);
  const lyricOffsetSec = useSettings((s) => s.value.lyricOffsetSec);
  const patch = useSettings((s) => s.patch);
  const setCommentOpen = useCommentPanel((s) => s.setOpen);
  const [queueOpen, setQueueOpen] = useState(false);
  const [scrub, setScrub] = useState<number | null>(null);

  const { lines, loading, instrumental } = useLyrics(track);

  const hue = coverHue(track.title);
  const pos = track.duration * progress;
  /* 正偏移 = 歌词提前：把比较用的位置往前推。 */
  const { index, sweep } = locateLine(lines, pos + lyricOffsetSec);
  const shown = scrub ?? progress;

  /*
   * 歌词默认跟着正在唱的那一句走。手动翻看时把行号钉住（pinned），
   * 滚轮与拖动改的都是它，播放本身不受影响；停手 6 秒自己回到当前行。
   */
  const [pinned, setPinned] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const lyricRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ id: number; y: number; base: number; moved: boolean } | null>(null);

  const lastLine = Math.max(0, lines.length - 1);
  const activeLine = Math.max(0, Math.min(lastLine, pinned ?? index));

  /* 换歌就把钉住的行号交还回去，免得落到下一首身上。 */
  useEffect(() => {
    setPinned(null);
  }, [track.id]);

  useEffect(() => {
    if (pinned === null) return;
    const timer = window.setTimeout(() => setPinned(null), PIN_BACK_MS);
    return () => window.clearTimeout(timer);
  }, [pinned]);

  /* 滚轮翻行：一次最多两行，触控板的惯性 delta 能到几百，照搬会甩出去。 */
  useEffect(() => {
    const node = lyricRef.current;
    if (!node || lines.length === 0) return;
    const onWheel = (event: WheelEvent): void => {
      if (!event.deltaY) return;
      event.preventDefault();
      const from = pinned ?? index;
      const step = Math.max(-2, Math.min(2, event.deltaY / 120));
      setPinned(Math.max(0, Math.min(lastLine, Math.round(from + step))));
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [pinned, index, lastLine, lines.length]);

  /* 拖动换行：超过 6px 才抢指针，否则点某一句跳过去的 click 会被吞掉。 */
  const onLyricDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || lines.length === 0) return;
    dragRef.current = { id: event.pointerId, y: event.clientY, base: activeLine, moved: false };
  };
  const onLyricMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    const dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.abs(dy) <= 6) return;
      drag.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(true);
    }
    setPinned(Math.max(0, Math.min(lastLine, Math.round(drag.base - dy / LINE_H))));
  };
  const endLyricDrag = (event: React.PointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    if (!drag.moved) return;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  /* 整叠上移，让当前行落在容器中线上。 */
  const shift = `translateY(${-activeLine * LINE_H}px)`;

  const ratioAt = (el: HTMLElement, clientX: number) => {
    const r = el.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width));
  };

  return (
    <div className={"now-page" + (roaming ? " is-roam" : "")} style={{ "--np-hue": hue } as CSSProperties}>
      <div className="np-glow" />

      <header className="np-top">
        <button className="back-link" onClick={back}>
          <Icon name="left" size={15} />
          返回
        </button>
        {roaming ? (
          <span className="np-tag on">
            <Icon name="radio" size={12} />
            漫游
          </span>
        ) : null}
      </header>

      <div className="np-body">
        <div className="np-left">
          <div className="np-cover">
            <Cover seed={track.title} src={track.cover} size={340} radius={16} />
            {roaming ? (
              <>
                <span className="np-ring a" />
                <span className="np-ring b" />
              </>
            ) : null}
          </div>

          <div className="np-meta">
            <div className="np-title">{track.title}</div>
            <div className="np-sub">
              {(track.artistRefs?.length
                ? track.artistRefs
                : track.artist.split(" / ").map((name, i) => ({ id: i === 0 ? (track.artistId ?? null) : null, name }))
              ).map((ar, i) => (
                <span className="np-artist" key={ar.name + i}>
                  {i > 0 ? <span className="np-dot">/</span> : null}
                  <button
                    className="np-link"
                    onClick={() =>
                      openDetail({
                        kind: "artist",
                        id: ar.id ? track.source + ":" + ar.id : undefined,
                        name: ar.name,
                      })
                    }
                  >
                    {ar.name}
                  </button>
                </span>
              ))}
              {track.album ? (
                <>
                  <span className="np-dot">·</span>
                  <button
                    className="np-link"
                    onClick={() =>
                      openDetail({
                        kind: "album",
                        id: track.albumId ? track.source + ":" + track.albumId : undefined,
                        name: track.album,
                      })
                    }
                  >
                    {track.album}
                  </button>
                </>
              ) : null}
              <span className="np-dot">·</span>
              <span className="np-src">
                <ProviderLogos ids={[track.source]} size={12} />
              </span>
            </div>
          </div>

          <div className="np-rec">
            {roaming ? (
              <button className="np-rec-btn reject" onClick={skip}>
                <Icon name="close" size={15} />
                不喜欢
              </button>
            ) : null}
            <button className={"np-rec-btn keep" + (liked ? " on" : "")} onClick={() => like(track)}>
              <Icon name="heart" size={15} />
              {liked ? "已喜欢" : "喜欢"}
            </button>
          </div>
        </div>

        <div
          className={"np-lyrics" + (dragging ? " is-drag" : "")}
          ref={lyricRef}
          onPointerDown={onLyricDown}
          onPointerMove={onLyricMove}
          onPointerUp={endLyricDrag}
          onPointerCancel={endLyricDrag}
        >
          {lines.length > 0 ? (
            <div
              className="np-lines"
              style={{ transform: shift, transition: dragging ? "none" : undefined }}
            >
              {lines.map((l, i) => (
                <button
                  key={l.t + ":" + i}
                  className={"np-line" + (i === index ? " on" : "") + (i < index ? " past" : "")}
                  style={
                    i === index ? ({ "--sweep": `${sweep * 100}%` } as CSSProperties) : undefined
                  }
                  onClick={() => seek(track.duration > 0 ? l.t / track.duration : 0)}
                >
                  <span className="np-text">
                    <span className="np-main">
                      {i === index && l.words.length > 0 ? (
                        l.words.map((w, wi) => (
                          <span className="np-glyph" key={wi}>
                            <span className="np-base">{w.text}</span>
                            <span
                              className="np-fill"
                              style={{ "--sweep": wordProgress(w, pos) * 100 + "%" } as CSSProperties}
                            >
                              {w.text}
                            </span>
                          </span>
                        ))
                      ) : (
                        <>
                          <span className="np-base">{l.text}</span>
                          {i === index ? (
                            <span
                              className="np-fill"
                              style={{ "--sweep": (sweep * 100).toFixed(1) + "%" } as CSSProperties}
                            >
                              {l.text}
                            </span>
                          ) : null}
                        </>
                      )}
                    </span>
                    {l.trans ? <span className="np-trans">{l.trans}</span> : null}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="np-nolyric">
              {loading ? "正在加载歌词" : instrumental ? "纯音乐" : "暂无歌词"}
            </p>
          )}
          {pinned !== null ? (
            <button className="np-back-live" onClick={() => setPinned(null)}>
              <Icon name="locate" size={14} />
              回到正在唱
            </button>
          ) : null}
        </div>
      </div>

      {/* 侧栏与底栏在这一页是收走的，进度与播放键只能由这一页给。 */}
      <div className="np-controls">
        <div
          className={"np-bar" + (scrub !== null ? " is-scrub" : "")}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setScrub(ratioAt(e.currentTarget, e.clientX));
          }}
          onPointerMove={(e) => {
            if (scrub === null) return;
            setScrub(ratioAt(e.currentTarget, e.clientX));
          }}
          onPointerUp={(e) => {
            if (scrub === null) return;
            seek(ratioAt(e.currentTarget, e.clientX));
            setScrub(null);
          }}
          onPointerCancel={() => setScrub(null)}
        >
          <div className="np-bar-fill" style={{ width: shown * 100 + "%" }} />
          <span className="np-bar-dot" style={{ left: shown * 100 + "%" }} />
        </div>

        <div className="np-ctrl-row">
          <span className="np-time tnum">
            {fmtDuration(track.duration * shown)} / {fmtDuration(track.duration)}
          </span>

          <div className="np-ctrl-mid">
            <button
              className={"icon-btn" + (shuffle ? " on-accent" : "")}
              aria-label="随机播放"
              onClick={toggleShuffle}
            >
              <Icon name="shuffle" size={17} />
            </button>
            <button className="icon-btn" aria-label="上一首" onClick={prev}>
              <Icon name="prev" size={20} />
            </button>
            <button className="play-btn" aria-label={playing ? "暂停" : "播放"} onClick={toggle}>
              <Icon name={playing ? "pause" : "play"} size={17} filled style={{ marginLeft: playing ? 0 : 2 }} />
            </button>
            <button className="icon-btn" aria-label="下一首" onClick={next}>
              <Icon name="next" size={20} />
            </button>
            <button
              className={"icon-btn repeat-btn" + (repeat !== "off" ? " on-accent" : "") + (repeat === "one" ? " one" : "")}
              aria-label="循环模式"
              title={repeat === "all" ? "列表循环" : repeat === "one" ? "单曲循环" : "不循环"}
              onClick={cycleRepeat}
            >
              <Icon name="repeat" size={17} />
            </button>
          </div>

          <div className="np-ctrl-right">
            <button
              className="rate-btn"
              aria-label="倍速"
              data-act="rate"
              onClick={cycleRate}
            >
              {rate === 1 ? "1.0x" : rate + "x"}
            </button>
            <button
              className="icon-btn"
              aria-label="评论"
              data-act="comments"
              onClick={() => setCommentOpen(true)}
            >
              <Icon name="comment" size={17} />
            </button>
            <button
              className={"icon-btn" + (queueOpen ? " on-accent" : "")}
              aria-label="队列"
              onClick={() => setQueueOpen((v) => !v)}
            >
              <Icon name="queue" size={17} />
            </button>
            <div className="vol">
              <button
                className="icon-btn"
                aria-label={muted ? "取消静音" : "静音"}
                onClick={toggleMute}
              >
                <Icon name={muted || volume === 0 ? "volumeMute" : "volume"} size={17} />
              </button>
              <div
                className="vol-track"
                role="presentation"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  void patch({ volume: ratioAt(e.currentTarget, e.clientX) });
                  if (muted) toggleMute();
                }}
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  void patch({ volume: ratioAt(e.currentTarget, e.clientX) });
                }}
              >
                <div className="vol-fill" style={{ width: (muted ? 0 : volume) * 100 + "%" }} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {queueOpen ? <QueuePanel onClose={() => setQueueOpen(false)} /> : null}
    </div>
  );
}
