import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { LyricSnapshotWire } from "../bridge/env";
import { wordProgress } from "../features/player/lyrics";
import { Icon } from "../ui/Icon";

const SIZES = [20, 24, 28, 32, 36];
const EMPTY: LyricSnapshotWire = { lines: [], title: "", artist: "", duration: 0, accent: "#8b7cff" };

/** 二分找当前行：歌词按时间升序，切行要跟着时钟走。 */
function lineAt(lines: { t: number }[], position: number): number {
  if (lines.length === 0) return -1;
  /* 前奏期间还没有命中任何一行，先显示第一行，避免条上出现空白。 */
  if (position < lines[0].t) return 0;
  let index = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].t <= position) index = i;
    else break;
  }
  return index;
}

/**
 * 桌面歌词条。
 *
 * 快照（整份时间轴）与时钟分开收：时钟 4Hz 推一次，页面拿到后按本地
 * `performance.now()` 外推，行切换不受主窗位置更新节流的影响。
 */
export function LyricWin() {
  const [snapshot, setSnapshot] = useState<LyricSnapshotWire>(EMPTY);
  const [hover, setHover] = useState(false);
  const [locked, setLocked] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [size, setSize] = useState(28);
  const [trans, setTrans] = useState(true);

  const clock = useRef({ position: 0, at: 0, playing: false });
  const bar = useRef<HTMLDivElement | null>(null);
  const tools = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const offSnapshot = window.aurora?.lyric.onSnapshot((value) => setSnapshot(value));
    const offClock = window.aurora?.lyric.onClock((value) => {
      clock.current = { position: value.position, at: performance.now(), playing: value.playing };
      setPlaying(value.playing);
      setPosition(value.position);
    });
    const offHover = window.aurora?.lyric.onHover((value) => setHover(value));
    const offPrefs = window.aurora?.lyric.onPrefs((value) => {
      if (SIZES.includes(value.size)) setSize(value.size);
      setTrans(value.translation !== false);
    });
    const offStatus = window.aurora?.lyric.onStatus((value) => setLocked(value.locked));
    void window.aurora?.lyric.state().then((value) => setLocked(value.locked));
    /* 页面挂载可能晚于主进程的 did-finish-load 补发，主动来要一份。 */
    void window.aurora?.lyric.snapshot().then((value) => {
      if (value) setSnapshot(value);
    });
    return () => {
      offSnapshot?.();
      offClock?.();
      offHover?.();
      offStatus?.();
      offPrefs?.();
    };
  }, []);

  /* 播放中每帧外推位置：跨进程只给锚点，画面自己走。 */
  useEffect(() => {
    let raf = 0;
    let lastPaint = 0;
    const tick = (now: number) => {
      if (document.hidden) {
        raf = 0;
        return;
      }
      const base = clock.current;
      if (base.playing && now - lastPaint >= 32) {
        const drift = (performance.now() - base.at) / 1000;
        setPosition(base.position + drift);
        lastPaint = now;
      }
      if (clock.current.playing) raf = requestAnimationFrame(tick);
      else raf = 0;
    };
    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else if (clock.current.playing && !raf) {
        raf = requestAnimationFrame(tick);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    if (playing && !document.hidden) raf = requestAnimationFrame(tick);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      cancelAnimationFrame(raf);
    };
  }, [playing]);

  /* 把文字的矩形与控制条的矩形报给主进程：锁定穿透时只有控制条能接管鼠标。 */
  useEffect(() => {
    const report = () => {
      const pick = (el: HTMLElement | null) => {
        if (!el) return null;
        const box = el.getBoundingClientRect();
        return { x: box.x, y: box.y, width: box.width, height: box.height };
      };
      window.aurora?.lyric.hitArea(pick(bar.current));
      window.aurora?.lyric.toolbarArea(pick(tools.current));
    };
    report();
    const observer = new ResizeObserver(report);
    if (bar.current) observer.observe(bar.current);
    if (tools.current) observer.observe(tools.current);
    window.addEventListener("resize", report);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", report);
    };
  }, [hover, locked, size, snapshot.lines.length]);

  const index = lineAt(snapshot.lines, position);
  const current = index >= 0 ? snapshot.lines[index] : null;
  const next = index + 1 < snapshot.lines.length ? snapshot.lines[index + 1] : null;
  const start = current?.t ?? 0;
  const end = current?.end ?? next?.t ?? start + 4;
  const sweep = current ? Math.min(1, Math.max(0, (position - start) / Math.max(0.6, end - start))) : 0;

  /* 有逐字就逐字点，没有就退回整行渐变（本地曲目、仅行级的旧快照）。 */
  const words = current && current.words.length > 0 ? current.words : [];
  const glyphs = words.length > 0;

  const title = snapshot.title || "Aurora";
  const text = current?.text || (snapshot.lines.length === 0 ? title : "");
  const step = (delta: number) => {
    const at = SIZES.indexOf(size);
    const nextSize = SIZES[Math.min(SIZES.length - 1, Math.max(0, at + delta))] ?? size;
    /* 字号存在设置里：主窗下次打开歌词、设置页读到的都是同一个值。 */
    setSize(nextSize);
    void window.aurora?.settings.patch({ lyricSize: nextSize });
  };

  const style = {
    "--lw-size": size + "px",
    "--lw-sweep": (sweep * 100).toFixed(1) + "%",
    "--lw-accent": snapshot.accent || "#8b7cff",
  } as CSSProperties;

  return (
    <div className={"lw" + (hover && !locked ? " is-hover" : "")} style={style}>
      <div className={"lw-bar" + (locked ? " is-locked" : "") + (playing ? "" : " is-idle")} ref={bar}>
        <span className={"lw-line" + (playing ? "" : " is-idle") + (glyphs ? " is-words" : "")}>
          {glyphs
            ? words.map((word, i) => (
                <span className="lw-glyph" key={i}>
                  <span className="lw-glyph-base">{word.text}</span>
                  <span
                    className="lw-glyph-fill"
                    style={{ "--lw-p": wordProgress(word, position) * 100 + "%" } as CSSProperties}
                  >
                    {word.text}
                  </span>
                </span>
              ))
            : text || " "}
        </span>
        {trans && current?.trans ? <span className="lw-trans">{current.trans}</span> : null}
        {next?.text && <span className="lw-next">{next.text}</span>}
      </div>

      {hover && (
        <div className="lw-tools" ref={tools}>
          <button className="lw-btn" onClick={() => window.aurora?.lyric.command("prev")} title="上一首">
            <Icon name="prev" size={14} />
          </button>
          <button className="lw-btn" onClick={() => window.aurora?.lyric.command("toggle")} title="播放/暂停">
            <Icon name={playing ? "pause" : "play"} size={14} />
          </button>
          <button className="lw-btn" onClick={() => window.aurora?.lyric.command("next")} title="下一首">
            <Icon name="next" size={14} />
          </button>
          <span className="lw-gap" />
          <button className="lw-btn" onClick={() => step(-1)} title="字号减小">A-</button>
          <button className="lw-btn" onClick={() => step(1)} title="字号增大">A+</button>
          <button
            className="lw-btn"
            data-act={locked ? "unlock" : "lock"}
            onClick={() => void window.aurora?.lyric.setLocked(!locked).then(setLocked)}
            title={locked ? "解锁后可拖动、调字号" : "锁定后鼠标穿过窗口"}
          >
            {locked ? "解锁" : "锁定"}
          </button>
          <button className="lw-btn" onClick={() => window.aurora?.lyric.close()} title="关闭桌面歌词">关闭</button>
        </div>
      )}
    </div>
  );
}
