import { memo, useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Cover, coverHue } from "../ui/Cover";
import { Icon } from "../ui/Icon";
import { fmtDuration, SOURCE_LABEL } from "../features/library/model";
import { ProviderLogos } from "../ui/ProviderLogo";
import { modeOf, usePlayer, type PlayMode } from "../features/player/store";
import { reloadStream } from "../features/player/engine";
import { isLocalQuality, qualityLabel, targetOf, usableTiers } from "../features/player/quality";
import { locateLine, useLyrics, wordProgress, type LyricLine } from "../features/player/lyrics";
import { useView } from "../app/view";
import { useSettings } from "../features/settings/store";
import { useAccounts } from "../features/account/useAccounts";
import { QueuePanel } from "../app/QueuePanel";
import { EqPanel } from "../app/EqPanel";
import { useCommentPanel } from "../app/commentPanel";

/** 一行歌词的高度，位移与裁剪都按这一个数算，错一个像素就会歪。 */
const LINE_H = 74;

/** 手动翻走歌词后停多久自己回到正在唱。 */
const PIN_BACK_MS = 6000;

/** 滚轮翻一行要累积的位移：鼠标一格约 100，触控板轻扫一次只有几像素。 */
const WHEEL_STEP = 100;

const MODE_LABEL: Record<PlayMode, string> = {
  order: "顺序播放",
  loop: "列表循环",
  one: "单曲循环",
  shuffle: "随机播放",
};

const MODE_ICON: Record<PlayMode, "order" | "repeat" | "repeatOne" | "shuffle"> = {
  order: "order",
  loop: "repeat",
  one: "repeatOne",
  shuffle: "shuffle",
};

/** 在可拖动条上按横坐标取比例，进度条与音量条共用。 */
function ratioAt(el: HTMLElement, clientX: number): number {
  const r = el.getBoundingClientRect();
  return Math.min(1, Math.max(0, (clientX - r.left) / r.width));
}

/*
 * 一行歌词。
 *
 * 抽成 memo 组件是为了逐字点亮的开销：progress 每 32ms 变一次，
 * 而一页有五十来行。原来每次变化都把 52 行 × 十几个逐字 span 全量 diff 一遍；
 * 现在只有「正在唱」那一行会拿到新 pos 重新渲染，其余行的 props 全是常量。
 */
type LyricRowProps = {
  line: LyricLine;
  /** 是不是正在唱的这一句。 */
  on: boolean;
  past: boolean;
  focus: boolean;
  /** 离居中那句几行：缩放、透明度、字色都按它算。 */
  far: number;
  /** 真位置只在当前行传，别的行一律 0，memo 才不会被每帧的新数字打穿。 */
  pos: number;
  /** 整行歌词（没有逐字时）的擦亮比例。 */
  sweep: number;
  /**
   * 逐字亮起交给 CSS 动画时，锚定那一刻的播放位置（秒）。
   * null = 这行不走动画（暂停中、被手动翻看、或根本不是当前行）。
   */
  live: number | null;
  onSeek: (t: number) => void;
};

const LyricRow = memo(function LyricRow({
  line,
  on,
  past,
  focus,
  far,
  pos,
  sweep,
  live,
  onSeek,
}: LyricRowProps) {
  const l = line;
  /* 只有正在唱的行才逐字铺开；别的行显示整行文本，省一半节点。 */
  const perWord = on && l.words.length > 0;
  return (
    <button
      className={
        "np-line" + (on ? " on" : "") + (past ? " past" : "") + (focus ? " focus" : "")
      }
      style={{ "--far": String(far) } as CSSProperties}
      onClick={() => onSeek(l.t)}
    >
      <span className="np-text">
        <span className="np-main">
          {perWord ? (
            l.words.map((w, wi) => (
              <span className="np-glyph" key={wi}>
                <span className="np-base">{w.text}</span>
                <span
                  className={live === null ? "np-fill" : "np-fill live"}
                  style={
                    live === null
                      ? ({ "--sweep": wordProgress(w, pos) * 100 + "%" } as CSSProperties)
                      : ({
                          "--sw-dur": Math.max(0.08, w.end - w.t) + "s",
                          "--sw-delay": -(live - w.t) + "s",
                        } as CSSProperties)
                  }
                >
                  {w.text}
                </span>
              </span>
            ))
          ) : (
            <>
              <span className="np-base">{l.text}</span>
              {on ? (
                <span
                  className={live === null ? "np-fill" : "np-fill live"}
                  style={
                    live === null
                      ? ({ "--sweep": (sweep * 100).toFixed(1) + "%" } as CSSProperties)
                      : ({
                          "--sw-dur": Math.max(0.08, l.end - l.t) + "s",
                          "--sw-delay": -(live - l.t) + "s",
                        } as CSSProperties)
                  }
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
  );
});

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
  const setRoam = usePlayer((s) => s.setRoam);
  const mode = usePlayer((s) => modeOf(s.shuffle, s.repeat));
  const cycleMode = usePlayer((s) => s.cycleMode);
  const rate = usePlayer((s) => s.rate);
  const cycleRate = usePlayer((s) => s.cycleRate);
  const muted = usePlayer((s) => s.muted);
  const toggleMute = usePlayer((s) => s.toggleMute);
  const quality = usePlayer((s) => s.quality);
  const trial = usePlayer((s) => s.trial);
  const busy = usePlayer((s) => s.loading || s.buffering);
  const qualityProvider = usePlayer((s) => s.qualityProvider);
  const liked = usePlayer((s) => s.likes.some((t) => t.id === track.id));
  const volume = useSettings((s) => s.value.volume);
  const lyricOffsetSec = useSettings((s) => s.value.lyricOffsetSec);
  const patch = useSettings((s) => s.patch);
  /* 这一档实际从哪家取到，就按那家列档位：母带只出现在网易云上。 */
  const byProvider = useSettings((s) => s.value.qualityByProvider);
  const fallbackQuality = useSettings((s) => s.value.quality);
  /* 均衡器关着的时候没有面板可开：入口直接禁用，别让人点了没反应。 */
  const eqEnabled = useSettings((s) => s.value.eqEnabled);
  const providerId = qualityProvider ?? track.source;
  const targetQuality = targetOf(byProvider, fallbackQuality, providerId);
  const { accounts } = useAccounts();
  /* 只列这个账号拿得到的档；拿不到的档放进来，就只剩「选了之后静默降级」。 */
  const tiers = usableTiers(providerId, accounts[providerId] ?? null);
  const menuKey = tiers.some((tier) => tier.key === targetQuality)
    ? targetQuality
    : tiers[tiers.length - 1]?.key ?? targetQuality;
  const setCommentOpen = useCommentPanel((s) => s.setOpen);
  const [queueOpen, setQueueOpen] = useState(false);
  const [eqOpen, setEqOpen] = useState(false);
  const [qOpen, setQOpen] = useState(false);
  const [scrub, setScrub] = useState<number | null>(null);

  /* 桌面歌词窗的开关归主进程管，这里只跟着广播走，免得两处各记一份。 */
  const [lyricOpen, setLyricOpen] = useState(false);
  useEffect(() => {
    void window.aurora?.lyric.state().then((st) => setLyricOpen(st.open));
    return window.aurora?.lyric.onStatus((st) => setLyricOpen(st.open));
  }, []);

  const { lines, loading, instrumental } = useLyrics(track);

  const hue = coverHue(track.title);
  const pos = track.duration * progress;
  /* 正偏移 = 歌词提前：把比较用的位置往前推。 */
  const { index, sweep } = locateLine(lines, pos + lyricOffsetSec);
  const shown = scrub ?? progress;
  /* 悬停进度条时给目标时间；拖动时沿用 scrub，两者只取一个。 */
  const [hover, setHover] = useState<number | null>(null);
  const preview = scrub ?? hover;

  /*
   * 歌词默认跟着正在唱的那一句走。手动翻看时把行号钉住（pinned），
   * 滚轮与拖动改的都是它，播放本身不受影响；停手 6 秒自己回到当前行。
   */
  const [pinned, setPinned] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  /* 拖动中的零头像素：行号只取整，余量补在这里，整叠才是连续跟手的。 */
  const [dragPx, setDragPx] = useState(0);
  const lyricRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ id: number; y: number; base: number; moved: boolean } | null>(null);
  const wheelAcc = useRef(0);

  const seekLine = useCallback(
    (t: number) => {
      /* 点哪句就跳哪句：先把手动翻看交还，多给 50ms 余量，免得落到上一句。 */
      setPinned(null);
      wheelAcc.current = 0;
      seek(track.duration > 0 ? Math.min(1, (t + 0.05) / track.duration) : 0);
    },
    [seek, track.duration],
  );

  /*
   * 逐字亮起交给 CSS 动画跑：行一换、暂停又起、或用户拉进度条跳了一大截
   * （相邻两次渲染的 pos 差超过 0.35 秒），就把当时的位置记成锚点。
   * 之后每字的 delay 固定，动画自己往前跑，不必每 32ms 由 React 改一次 clip-path。
   */
  const sweepAnchor = useRef(0);
  const sweepKey = useRef("");
  const lastPos = useRef(-1);
  const anchorKey = (pinned === null && playing ? "live" : "idle") + ":" + track.id + ":" + index;
  const jumped = Math.abs(pos - lastPos.current) > 0.35;
  if (jumped || sweepKey.current !== anchorKey) {
    sweepKey.current = anchorKey;
    sweepAnchor.current = pos;
  }
  lastPos.current = pos;

  const lastLine = Math.max(0, lines.length - 1);
  const activeLine = Math.max(0, Math.min(lastLine, pinned ?? index));

  /* 换歌就把钉住的行号交还回去，免得落到下一首身上；滚轮余量也一起清掉。 */
  useEffect(() => {
    setPinned(null);
    wheelAcc.current = 0;
  }, [track.id]);

  useEffect(() => {
    if (pinned === null) return;
    const timer = window.setTimeout(() => setPinned(null), PIN_BACK_MS);
    return () => window.clearTimeout(timer);
  }, [pinned]);

  /*
   * 滚轮翻行：先累积位移，凑够一行才动。
   *
   * 原来拿单次 deltaY 除以行高再四舍五入：鼠标一格 100 还行，触控板轻扫一次
   * 只有几像素，除完是 0.0x，取整回原行——轻扫既翻不动一行，又把 pinned 设成
   * 当前行，底下还多冒出一个「回到正在唱」。余量留在 wheelAcc 里攒着。
   */
  useEffect(() => {
    const node = lyricRef.current;
    if (!node || lines.length === 0) return;
    const onWheel = (event: WheelEvent): void => {
      if (!event.deltaY) return;
      event.preventDefault();
      wheelAcc.current += event.deltaY;
      const rows =
        wheelAcc.current > 0
          ? Math.floor(wheelAcc.current / WHEEL_STEP)
          : Math.ceil(wheelAcc.current / WHEEL_STEP);
      if (rows === 0) return;
      wheelAcc.current -= rows * WHEEL_STEP;
      const from = pinned ?? index;
      /* 触控板惯性一次能到几百像素，一次最多三行，再多像失控。 */
      const step = Math.max(-3, Math.min(3, rows));
      setPinned(Math.max(0, Math.min(lastLine, from + step)));
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [pinned, index, lastLine, lines.length]);

  /* 拖动换行：超过 6px 才抢指针，否则点某一句跳过去的 click 会被吞掉。 */
  const onLyricDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || lines.length === 0) return;
    dragRef.current = { id: event.pointerId, y: event.clientY, base: activeLine, moved: false };
    setDragPx(0);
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
    /*
     * 老版那条手感：拖动时画面跟着手指走，而不是一格一格跳。
     * 行号取整喂给 pinned（远近层次、焦点行都按它算），
     * 小数余量记成像素补在位移上，松手再让 620ms 的过渡把这半格收干净。
     */
    const raw = Math.max(0, Math.min(lastLine, drag.base - dy / LINE_H));
    const seat = Math.round(raw);
    setPinned(seat);
    setDragPx((raw - seat) * LINE_H);
  };
  const endLyricDrag = (event: React.PointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    if (!drag.moved) return;
    setDragging(false);
    setDragPx(0);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  /* 整叠上移，让当前行落在容器中线上；拖动时再叠上那只手指的零头。 */
  const shift = `translateY(${-activeLine * LINE_H + dragPx}px)`;

  return (
    <div className={"now-page" + (roaming ? " is-roam" : "")} style={{ "--np-hue": hue } as CSSProperties}>
      <div className="np-glow" />

      <header className="np-top">
        <button className="np-back" aria-label="返回" onClick={back}>
          <Icon name="left" size={17} />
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
                <LyricRow
                  key={l.t + ":" + i}
                  line={l}
                  on={i === index}
                  past={i < index}
                  /* 被钉在正中的那句（翻看时才存在）：靠提亮 + 居中说明位置，不额外描边。 */
                  focus={pinned !== null && activeLine !== index && i === activeLine}
                  far={Math.min(4, Math.abs(i - activeLine))}
                  pos={i === index ? pos : 0}
                  sweep={i === index ? sweep : 0}
                  live={i === index && playing && pinned === null ? sweepAnchor.current : null}
                  onSeek={seekLine}
                />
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
              <span className="np-back-pos tnum">
                {activeLine + 1} / {lines.length}
              </span>
            </button>
          ) : null}
        </div>
      </div>

      {/* 侧栏与底栏在这一页是收走的，进度与播放键只能由这一页给。 */}
      <footer className="np-foot">
        {/* 进度一行：时间贴左，时长贴右，条子在中间撑满——和舞台那套同源。 */}
        <div className="np-bar-row">
          <span className="np-time tnum">{fmtDuration(track.duration * shown)}</span>
          <div
            className={"np-bar" + (scrub !== null ? " is-scrub" : "")}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setScrub(ratioAt(e.currentTarget, e.clientX));
            }}
            onPointerMove={(e) => {
              const ratio = ratioAt(e.currentTarget, e.clientX);
              setHover(ratio);
              if (scrub !== null) setScrub(ratio);
            }}
            onPointerUp={(e) => {
              if (scrub === null) return;
              seek(ratioAt(e.currentTarget, e.clientX));
              setScrub(null);
            }}
            onPointerCancel={() => setScrub(null)}
            onPointerLeave={() => setHover(null)}
          >
            <div className="np-bar-fill" style={{ width: shown * 100 + "%" }} />
            <span className="np-bar-dot" style={{ left: shown * 100 + "%" }} />
            {/* 条子只有 4px，看不出拖到哪；悬停与拖动都给个贴指针的时间。 */}
            {preview !== null && track.duration > 0 && (
              <span className="np-tip" style={{ left: preview * 100 + "%" }}>
                {fmtDuration(track.duration * preview)}
              </span>
            )}
          </div>
          <span className="np-time tnum">{fmtDuration(track.duration)}</span>
        </div>

        {/*
         * 工具行三分：左一组、中间三键、右一组。
         * 用 grid 的 1fr auto 1fr 而不是绝对定位——两侧各挂几颗都不影响中间那格，
         * 播放键始终坐在窗口几何中心（这条是定规，不能偏）。
         */}
        <div className="np-acts">
          <div className="np-acts-side np-acts-side--start">
            {roaming ? null : (
              <button
                className={"icon-btn" + (mode !== "order" ? " on-accent" : "")}
                data-act="mode"
                aria-label={MODE_LABEL[mode]}
                title={MODE_LABEL[mode]}
                onClick={cycleMode}
              >
                <Icon name={MODE_ICON[mode]} size={17} />
              </button>
            )}
            {trial ? (
              <span className="pb-trial" title="这首只有试听片段（没购买或没登录）">
                试听
              </span>
            ) : null}
            {quality ? (
              <span className="pb-quality-wrap">
                <button
                  className="pb-quality"
                  data-act="quality"
                  aria-label="切换音质"
                  title="切换音质"
                  onClick={() => setQOpen((v) => !v)}
                >
                  {qualityLabel(quality)}
                </button>
                {qOpen ? (
                  <>
                    <div className="q-mask" onClick={() => setQOpen(false)} />
                    <div className="q-menu" role="menu">
                      <p className="q-head">音质 · {SOURCE_LABEL[providerId as keyof typeof SOURCE_LABEL] ?? ""}</p>
                      {tiers.map((q) => (
                        <button
                          key={q.key}
                          className={"q-item" + (q.key === menuKey ? " on" : "")}
                          data-quality={q.key}
                          role="menuitem"
                          onClick={() => {
                            setQOpen(false);
                            if (q.key === menuKey) return;
                            void patch({ qualityByProvider: { ...byProvider, [providerId]: q.key } }).then(() =>
                              void reloadStream(usePlayer.getState().track),
                            );
                          }}
                        >
                          <span className="q-name">{q.label}</span>
                          <span className="q-note">{q.note}</span>
                        </button>
                      ))}
                      <p className="q-foot">
                        {isLocalQuality(quality)
                          ? "正在播放本地文件，切换后重新取流。"
                          : "当前实际档位：" + (qualityLabel(quality))}
                      </p>
                    </div>
                  </>
                ) : null}
              </span>
            ) : null}
            <button className="rate-btn" aria-label="倍速" data-act="rate" onClick={cycleRate}>
              {rate === 1 ? "1.0x" : rate + "x"}
            </button>
          </div>

          <div className="np-transport">
            <button className="icon-btn" aria-label="上一首" onClick={prev}>
              <Icon name="prev" size={20} />
            </button>
            <button
              className={"play-btn" + (busy ? " is-loading" : "")}
              aria-busy={busy}
              aria-label={playing ? "暂停" : "播放"}
              onClick={toggle}
            >
              <Icon name={playing ? "pause" : "play"} size={17} filled style={{ marginLeft: playing ? 0 : 2 }} />
            </button>
            <button className="icon-btn" aria-label="下一首" onClick={next}>
              <Icon name="next" size={20} />
            </button>
          </div>

          <div className="np-acts-side np-acts-side--end">
            {roaming ? (
              <button
                className="icon-btn on-accent"
                data-act="roam"
                aria-label="退出漫游"
                title="退出漫游"
                onClick={() => setRoam(false)}
              >
                <Icon name="radio" size={17} />
              </button>
            ) : null}
            <button
              className="icon-btn"
              aria-label="评论"
              data-act="comments"
              onClick={() => setCommentOpen(true)}
            >
              <Icon name="comment" size={17} />
            </button>
            <button
              className={"icon-btn" + (eqOpen ? " on-accent" : "")}
              aria-label="均衡器"
              title={eqEnabled ? "均衡器" : "均衡器已在设置里关闭"}
              data-act="eq"
              disabled={!eqEnabled}
              onClick={() => {
                setEqOpen((v) => !v);
                setQueueOpen(false);
              }}
            >
              <Icon name="sliders" size={17} />
            </button>
            <button
              className={"icon-btn" + (queueOpen ? " on-accent" : "")}
              aria-label="队列"
              title="播放队列"
              onClick={() => {
                setQueueOpen((v) => !v);
                setEqOpen(false);
              }}
            >
              <Icon name="queue" size={17} />
            </button>
            <button
              className={"icon-btn" + (lyricOpen ? " on-accent" : "")}
              data-act="lyric-window"
              aria-label="桌面歌词"
              title="桌面歌词"
              onClick={() => void window.aurora?.lyric.toggle().then(setLyricOpen)}
            >
              <Icon name="desktopLyric" size={17} />
            </button>
            <div className="vol">
              <button className="icon-btn" aria-label={muted ? "取消静音" : "静音"} onClick={toggleMute}>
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
      </footer>

      {queueOpen ? <QueuePanel onClose={() => setQueueOpen(false)} /> : null}
      {eqOpen ? <EqPanel onClose={() => setEqOpen(false)} /> : null}
    </div>
  );
}
