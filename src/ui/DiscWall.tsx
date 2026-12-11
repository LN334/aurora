import { useEffect, useLayoutEffect, useRef } from "react";
import { coverBackground } from "./Cover";
import { sizedCover } from "./coverUrl";

export type DiscTile = { key: string; label: string; tint: string; cover?: string | null };

/* 弧线参数：相邻两张的横向步长、外圈收窄、下坠、倾斜、缩放 */
const STEP = 88;
const ARC = 5;
const DROP = 14;
const TILT = 8.5;
const SHRINK = 0.09;
const CENTER_GROW = 0.05;
/* 同时摊开的张数（左右各四张） */
const REACH = 4;
const WHEEL = 110;
const WHEEL_MAX = 2;
const HOLD_MS = 220;
const SLOP = 4;
/* 远距离用速度模型，最后一格半用弹簧落位 */
const GAIN = 8;
const SPEED_MAX = 11;
const REACT = 26;
const EPS = 0.004;
const SPRING_ZONE = 1.2;
const SPRING_K = 190;
const SPRING_C = 14;

function wrap(v: number, n: number): number {
  return ((v % n) + n) % n;
}

/**
 * 每日推荐的封面墙：一条沿弧线摊开的封面带，中间那张正对、最大、最亮，
 * 越往外越小、越下沉、越斜。滚轮 / 拖动 / 左右键翻，点中间的放那首。
 *
 * 位置是连续量 pos，取模到 tiles 上，所以能一路转下去。
 * 手感靠三件事：九个槽位 DOM 从头到尾不重建（只写内联 transform）、
 * 每帧走多远只由「离目标多远」决定（与滚轮事件何时到达无关）、
 * 换图只在槽位真正滚到另一首时发生。
 */
export function DiscWall({
  tiles,
  onPlay,
}: {
  tiles: DiscTile[];
  /** 点了正中的那张，参数是它在 tiles 里的下标 */
  onPlay: (index: number) => void;
}) {
  const count = Math.max(1, tiles.length);
  const countRef = useRef(count);
  countRef.current = count;
  const tilesRef = useRef(tiles);
  tilesRef.current = tiles;

  const wall = useRef<HTMLDivElement | null>(null);
  const nodes = useRef<(HTMLDivElement | null)[]>([]);
  const shown = useRef<number[]>([]);
  const posEl = useRef<HTMLSpanElement | null>(null);
  const nameEl = useRef<HTMLSpanElement | null>(null);
  const posRef = useRef(0);
  const aimRef = useRef(0);
  const holdRef = useRef(0);
  const paintedRef = useRef(Number.NaN);
  const rafRef = useRef(0);
  const velRef = useRef(0);
  const clockRef = useRef(0);
  const memoRef = useRef({ t: [] as string[], z: [] as number[], c: [] as boolean[], o: [] as number[] });
  const dragRef = useRef<{
    id: number;
    x: number;
    base: number;
    moved: boolean;
    at: number;
    lastX: number;
    speed: number;
    slot: number;
  } | null>(null);

  const paint = (slot: number, index: number): void => {
    const el = nodes.current[slot + REACH];
    const tile = tilesRef.current[index];
    if (!el) return;
    if (tile?.cover) {
      el.style.background = "center / cover no-repeat url(\"" + sizedCover(tile.cover, 260) + "\")";
    } else {
      el.style.background = tile ? tile.tint : "none";
    }
    el.setAttribute("aria-label", tile?.label || "封面");
  };

  /* 数据换了：九个槽位重新认一遍 */
  useLayoutEffect(() => {
    shown.current = [];
    paintedRef.current = Number.NaN;
  }, [tiles]);

  useEffect(() => {
    let alive = true;
    const tick = (now: number): void => {
      if (!alive) return;
      if (document.hidden) {
        rafRef.current = 0;
        return;
      }
      const previous = clockRef.current || now;
      clockRef.current = now;
      const dt = Math.min(0.05, Math.max(0.004, (now - previous) / 1000));
      if (!dragRef.current && now > holdRef.current) {
        aimRef.current = Math.round(aimRef.current);
      }
      const aim = aimRef.current;
      const gap = aim - posRef.current;
      if (!dragRef.current) {
        if (Math.abs(gap) < EPS && Math.abs(velRef.current) < 0.06) {
          posRef.current = aim;
          velRef.current = 0;
        } else if (Math.abs(gap) > SPRING_ZONE) {
          const want = Math.max(-SPEED_MAX, Math.min(SPEED_MAX, gap * GAIN + Math.sign(gap) * 0.45));
          velRef.current += (want - velRef.current) * Math.min(1, dt * REACT);
          posRef.current += velRef.current * dt;
        } else {
          const acc = gap * SPRING_K - velRef.current * SPRING_C;
          velRef.current += acc * dt;
          posRef.current += velRef.current * dt;
        }
      }
      const pos = posRef.current;
      const anchor = Math.round(pos);
      const frac = pos - anchor;
      const total = countRef.current;
      const list = tilesRef.current;
      const memo = memoRef.current;

      for (let slot = -REACH; slot <= REACH; slot += 1) {
        const i = slot + REACH;
        const el = nodes.current[i];
        if (!el) continue;
        const expected = wrap(anchor + slot, total);
        if (shown.current[i] !== expected) {
          shown.current[i] = expected;
          paint(slot, expected);
        }
        const offset = slot - frac;
        const far = Math.abs(offset);
        const spread = far * STEP - Math.pow(far, 1.7) * ARC;
        const x = Math.sign(offset) * spread;
        const lift = far < 1 ? -6 * (1 - far * far) : 0;
        const y = lift + Math.max(0, far - 1) * DROP + (far > 1 ? Math.min(far - 1, 2) * 6 : 0);
        const rot = Math.sign(offset) * Math.min(far, 3) * TILT;
        const scale = 1 + CENTER_GROW - Math.min(far, REACH) * SHRINK;
        const transform =
          "translate3d(" + x.toFixed(1) + "px, " + y.toFixed(1) + "px, 0) rotate(" + rot.toFixed(2) + "deg) scale(" + scale.toFixed(3) + ")";
        if (transform !== memo.t[i]) {
          el.style.transform = transform;
          memo.t[i] = transform;
        }
        const z = Math.round((REACH + 1 - Math.min(far, REACH)) * 100);
        if (z !== memo.z[i]) {
          el.style.zIndex = String(z);
          memo.z[i] = z;
        }
        const center = far < 0.5;
        if (center !== memo.c[i]) {
          el.classList.toggle("is-center", center);
          memo.c[i] = center;
        }
        const band = Math.min(REACH, Math.round(far));
        const alpha = band >= 4 ? 0.42 : band === 3 ? 0.78 : 1;
        if (alpha !== memo.o[i]) {
          el.style.opacity = String(alpha);
          memo.o[i] = alpha;
        }
      }

      if (anchor !== paintedRef.current) {
        paintedRef.current = anchor;
        const index = wrap(anchor, total);
        const tile = list[index];
        if (posEl.current) posEl.current.textContent = index + 1 + " / " + total;
        if (nameEl.current) nameEl.current.textContent = tile ? tile.label : "";
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      } else if (!rafRef.current) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisibility);
      cancelAnimationFrame(rafRef.current);
    };
  }, []);

  /* 滚轮自己挂：React 的 onWheel 是 passive，preventDefault 无效 */
  useEffect(() => {
    const el = wall.current;
    if (!el) return;
    const wheel = (event: WheelEvent): void => {
      const raw = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (!raw) return;
      event.preventDefault();
      const delta = Math.max(-WHEEL_MAX, Math.min(WHEEL_MAX, raw / WHEEL));
      aimRef.current += delta;
      holdRef.current = performance.now() + HOLD_MS;
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const step = (delta: number): void => {
    aimRef.current += delta;
    holdRef.current = performance.now() + HOLD_MS;
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const hit = (event.target as HTMLElement).closest<HTMLElement>("[data-slot]");
    dragRef.current = {
      id: event.pointerId,
      x: event.clientX,
      base: aimRef.current,
      moved: false,
      at: performance.now(),
      lastX: event.clientX,
      speed: 0,
      slot: hit ? Number(hit.dataset.slot) : 0,
    };
    wall.current?.classList.add("is-drag");
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const active = dragRef.current;
    if (!active || active.id !== event.pointerId) return;
    const dx = event.clientX - active.x;
    if (!active.moved && Math.abs(dx) > SLOP) active.moved = true;
    if (!active.moved) return;
    const next = active.base - dx / STEP;
    aimRef.current = next;
    posRef.current = next;
    velRef.current = 0;
    const elapsed = performance.now() - active.at;
    if (elapsed > 0) active.speed = (event.clientX - active.lastX) / elapsed;
    active.at = performance.now();
    active.lastX = event.clientX;
  };

  const endDrag = (cancelled: boolean): void => {
    const active = dragRef.current;
    if (!active) return;
    dragRef.current = null;
    wall.current?.classList.remove("is-drag");
    if (cancelled) {
      aimRef.current = Math.round(posRef.current);
      velRef.current = 0;
      return;
    }
    if (!active.moved) {
      /* 点正中的才开唱；点边上的先转到中间，免得手一抖就切歌 */
      const offset = active.slot - (posRef.current - paintedRef.current);
      if (Math.abs(offset) < 0.5) {
        onPlay(wrap(paintedRef.current + active.slot, countRef.current));
        return;
      }
      aimRef.current += offset;
      holdRef.current = performance.now() + HOLD_MS;
      return;
    }
    const thrown = (-active.speed * 1000) / STEP;
    velRef.current = Math.max(-SPEED_MAX, Math.min(SPEED_MAX, thrown));
    aimRef.current = posRef.current + velRef.current * 0.16;
    holdRef.current = performance.now() + 160;
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      step(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      step(1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onPlay(wrap(Math.round(aimRef.current), countRef.current));
    }
  };

  const slots: number[] = [];
  for (let slot = -REACH; slot <= REACH; slot += 1) slots.push(slot);

  return (
    <div
      ref={wall}
      className="disc-wall"
      role="group"
      aria-roledescription="封面墙"
      aria-label="每日推荐，滚轮或方向键翻看，点中央播放"
      tabIndex={0}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => endDrag(false)}
      onPointerCancel={() => endDrag(true)}
    >
      {slots.map((slot) => (
        <div
          key={slot}
          className="disc-tile"
          data-slot={slot}
          ref={(el) => {
            nodes.current[slot + REACH] = el;
          }}
        />
      ))}
      <div className="disc-readout">
        <span className="disc-pos" ref={posEl} />
        <span className="disc-name" ref={nameEl} />
      </div>
    </div>
  );
}

export function tilesOf(items: { title: string; sub?: string; label?: string }[]): DiscTile[] {
  return items.map((it) => ({
    key: it.title,
    label: it.label ?? it.title,
    tint: coverBackground(it.title),
  }));
}
