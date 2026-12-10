import { useEffect, useRef } from "react";
import { audioInfo, spectrumBytes, waveformBytes } from "../features/player/eq";

/**
 * 实时电平：频谱柱 + 时域波形 + 峰值 / RMS / 削波 / 输出采样率。
 *
 * 调推子时真正要看的不是曲线好不好看，而是提完低频有没有开始削波，所以这几项
 * 读数直接摆在图下面。图形与数字一律直写 DOM：每帧 setState 会把十个推子连同
 * 面板一起重渲染。
 */
export function EqMeter() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peakRef = useRef<HTMLSpanElement | null>(null);
  const rmsRef = useRef<HTMLSpanElement | null>(null);
  const clipRef = useRef<HTMLSpanElement | null>(null);
  const rateRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const paint = canvas?.getContext("2d") ?? null;
    if (!canvas || !paint) return;
    const styles = getComputedStyle(document.documentElement);
    const accent = styles.getPropertyValue("--accent").trim() || "#8b7cff";
    const accent2 = styles.getPropertyValue("--accent-2").trim() || "#4ad3c4";
    let raf = 0;
    let clipUntil = 0;
    let textAt = 0;
    let infoAt = 0;

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) return;
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      paint.setTransform(dpr, 0, 0, dpr, 0, 0);
      paint.clearRect(0, 0, width, height);
      /* 底线：频谱柱从它往上长，波形绕显示区中线摆。 */
      paint.strokeStyle = "rgba(255, 255, 255, 0.08)";
      paint.lineWidth = 1;
      paint.beginPath();
      paint.moveTo(0, height - 1);
      paint.lineTo(width, height - 1);
      paint.stroke();

      const spectrum = spectrumBytes();
      const wave = waveformBytes();
      if (!spectrum || !wave) {
        paint.fillStyle = "rgba(255, 255, 255, 0.32)";
        paint.font = "12px system-ui, sans-serif";
        paint.fillText("还没有声音：先放一首", 12, height / 2 + 4);
        if (peakRef.current) peakRef.current.textContent = "—";
        if (rmsRef.current) rmsRef.current.textContent = "—";
        if (clipRef.current) clipRef.current.textContent = "—";
        if (rateRef.current) rateRef.current.textContent = "—";
        return;
      }

      drawBars(paint, spectrum, width, height, accent);
      drawWave(paint, wave, width, height, accent2);

      /* 每秒十次刷新读数就够，读数跳太快反而看不清。 */
      if (now - textAt < 100) return;
      textAt = now;
      const level = measure(wave);
      if (peakRef.current) peakRef.current.textContent = formatDb(toDb(level.peak));
      if (rmsRef.current) rmsRef.current.textContent = formatDb(toDb(level.rms));
      if (level.peak >= 0.99) clipUntil = now + 3000;
      if (clipRef.current) clipRef.current.textContent = now < clipUntil ? "有" : "无";
      if (now - infoAt >= 900) {
        infoAt = now;
        const info = audioInfo();
        if (rateRef.current) {
          rateRef.current.textContent = info ? (info.sampleRate / 1000).toFixed(1) + " kHz" : "未建立";
        }
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="eq-live">
      <div className="eq-live-head">
        <span className="eq-live-title">实时电平</span>
        <span className="eq-live-hint">调推子时看这里</span>
      </div>
      <canvas className="eq-live-scope" ref={canvasRef} aria-hidden="true" />
      <div className="eq-live-meters">
        <span>
          <i className="eq-live-k">峰值</i>
          <b className="eq-live-v" ref={peakRef}>—</b>
        </span>
        <span>
          <i className="eq-live-k">RMS</i>
          <b className="eq-live-v" ref={rmsRef}>—</b>
        </span>
        <span>
          <i className="eq-live-k">削波</i>
          <b className="eq-live-v" ref={clipRef}>—</b>
        </span>
        <span>
          <i className="eq-live-k">输出</i>
          <b className="eq-live-v" ref={rateRef}>—</b>
        </span>
      </div>
    </div>
  );
}

function drawBars(
  paint: CanvasRenderingContext2D,
  spectrum: Uint8Array,
  width: number,
  height: number,
  color: string,
): void {
  const bars = 44;
  const bins = spectrum.length;
  const slot = width / bars;
  for (let i = 0; i < bars; i += 1) {
    /*
     * 平方映射近似对数：线性分桶会把 20Hz 到 2kHz 全挤进左边十分之一，
     * 看上去永远是右边一条平线。
     */
    const from = Math.floor(Math.pow(i / bars, 2) * bins);
    const to = Math.max(from + 1, Math.floor(Math.pow((i + 1) / bars, 2) * bins));
    let top = 0;
    for (let bin = from; bin < to; bin += 1) {
      if (spectrum[bin] > top) top = spectrum[bin];
    }
    const ratio = top / 255;
    paint.globalAlpha = 0.32 + ratio * 0.58;
    paint.fillStyle = color;
    const barHeight = Math.max(1, ratio * (height - 6));
    paint.fillRect(i * slot + 1, height - barHeight, Math.max(1, slot - 2), barHeight);
  }
  paint.globalAlpha = 1;
}

function drawWave(
  paint: CanvasRenderingContext2D,
  wave: Uint8Array,
  width: number,
  height: number,
  color: string,
): void {
  paint.strokeStyle = color;
  paint.globalAlpha = 0.72;
  paint.lineWidth = 1;
  paint.beginPath();
  for (let i = 0; i < wave.length; i += 1) {
    const x = (i / (wave.length - 1)) * width;
    const y = (wave[i] / 255) * height;
    if (i === 0) paint.moveTo(x, y);
    else paint.lineTo(x, y);
  }
  paint.stroke();
  paint.globalAlpha = 1;
}

function measure(wave: Uint8Array): { peak: number; rms: number } {
  let peak = 0;
  let sum = 0;
  for (const byte of wave) {
    const value = (byte - 128) / 128;
    const magnitude = value < 0 ? -value : value;
    if (magnitude > peak) peak = magnitude;
    sum += value * value;
  }
  return { peak, rms: Math.sqrt(sum / wave.length) };
}

function toDb(value: number): number {
  return value > 0.00001 ? 20 * Math.log10(value) : Number.NEGATIVE_INFINITY;
}

function formatDb(value: number): string {
  return Number.isFinite(value) ? value.toFixed(1) + " dB" : "静音";
}
