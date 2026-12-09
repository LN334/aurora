import { useEffect, useRef } from "react";
import { spectrumBars } from "../features/player/eq";
import { usePlayer } from "../features/player/store";

const BARS = 32;

/**
 * 电平：跟着 analyser 走，直接改 DOM 高度，不走 state。
 * 每帧 setState 三十几次会把整个面板连带推子一起重渲染。
 */
export function EqMeter() {
  const ref = useRef<HTMLDivElement>(null);
  const playing = usePlayer((s) => s.playing);

  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const bars = Array.from(host.children) as HTMLElement[];
    let raf = 0;
    let lastPaint = 0;
    const tick = (now: number) => {
      if (document.hidden) {
        raf = 0;
        return;
      }
      if (now - lastPaint >= 32) {
        const values = spectrumBars(BARS);
        for (let i = 0; i < bars.length; i += 1) {
          const value = values[i] ?? 0;
          bars[i].style.transform = `scaleY(${Math.max(0.02, value).toFixed(3)})`;
        }
        lastPaint = now;
      }
      if (playing) raf = requestAnimationFrame(tick);
      else raf = 0;
    };
    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else if (playing && !raf) {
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

  return (
    <div className="eq-meter" ref={ref} aria-hidden="true">
      {Array.from({ length: BARS }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  );
}
