import { useEffect, useRef } from "react";
import { spectrumBars } from "../features/player/eq";

const BARS = 32;

/**
 * 电平：跟着 analyser 走，直接改 DOM 高度，不走 state。
 * 每帧 setState 三十几次会把整个面板连带推子一起重渲染。
 */
export function EqMeter() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const bars = Array.from(host.children) as HTMLElement[];
    let raf = 0;
    const tick = () => {
      const values = spectrumBars(BARS);
      for (let i = 0; i < bars.length; i += 1) {
        const value = values[i] ?? 0;
        bars[i].style.transform = `scaleY(${Math.max(0.02, value).toFixed(3)})`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="eq-meter" ref={ref} aria-hidden="true">
      {Array.from({ length: BARS }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  );
}
