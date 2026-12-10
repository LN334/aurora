import { useSettings } from "../settings/store";

/** 与旧版同一套频段：10 段，最低低频、最高高频。 */
export const EQ_BANDS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_MIN = -12;
export const EQ_MAX = 12;

export interface EqPreset {
  name: string;
  gains: number[];
}

/** 预设是起点，不是「正确」：音色一半取决于耳机与房间。 */
export const EQ_PRESETS: EqPreset[] = [
  { name: "平直", gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { name: "低频加强", gains: [6, 5, 3, 1, 0, 0, 0, 0, 0, 0] },
  { name: "人声", gains: [-2, -1, 0, 2, 4, 4, 3, 1, 0, 0] },
  { name: "器乐", gains: [4, 3, 1, 0, -1, -1, 0, 1, 2, 3] },
  { name: "降低齿音", gains: [0, 0, 0, 0, 0, -1, -2, -3, -2, 0] },
];

/** 页面生成代理地址：上游 url 是绝对地址，base64url 后塞进 path。 */
export function remoteUrl(target: string): string {
  const id = btoa(encodeURIComponent(target))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return "aurora-remote://media/" + id;
}

let ctx: AudioContext | null = null;
let source: MediaElementAudioSourceNode | null = null;
let bands: BiquadFilterNode[] = [];
let analyser: AnalyserNode | null = null;
let sample = new Uint8Array(0);
let graphFor: HTMLAudioElement | null = null;

/**
 * 把 <audio> 接进 Web Audio，并串上 10 段均衡。
 *
 * 元素只能被 createMediaElementSource 接管一次，所以整首歌共用一个图；
 * 切歌只换 src，不动图。
 */
export function attachEq(el: HTMLAudioElement): void {
  if (graphFor === el) return;
  graphFor = el;
  ctx = new AudioContext({ latencyHint: "playback" });
  source = ctx.createMediaElementSource(el);
  bands = EQ_BANDS.map((freq, i) => {
    const band = ctx!.createBiquadFilter();
    band.type = i === 0 ? "lowshelf" : i === EQ_BANDS.length - 1 ? "highshelf" : "peaking";
    band.frequency.value = freq;
    band.Q.value = 0.9;
    band.gain.value = 0;
    return band;
  });
  analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  sample = new Uint8Array(analyser.fftSize);

  let node: AudioNode = source;
  for (const band of bands) {
    node.connect(band);
    node = band;
  }
  node.connect(analyser);
  analyser.connect(ctx.destination);

  /* 探针用：读 rms 判断有没有真信号（静音比报错更难查）。 */
  (window as unknown as { __eq?: unknown }).__eq = {
    level: () => {
      if (!analyser) return 0;
      analyser.getByteTimeDomainData(sample);
      let sum = 0;
      for (const value of sample) {
        const v = (value - 128) / 128;
        sum += v * v;
      }
      return Math.sqrt(sum / sample.length);
    },
    gains: () => bands.map((b) => b.gain.value),
    state: () => ({ state: ctx?.state ?? "closed", bands: bands.length }),
  };
}

/** 设置一改就调这里：关掉时把每段都归零，而不是留一条看不见的曲线。 */
export function applyEq(): void {
  const { eqEnabled, eqGains } = useSettings.getState().value;
  bands.forEach((band, i) => {
    const gain = eqEnabled ? (eqGains[i] ?? 0) : 0;
    band.gain.value = Math.min(EQ_MAX, Math.max(EQ_MIN, gain));
  });
}

let freqData = new Uint8Array(0);

/** 原始频谱字节（0–255），给调音台的电平图用；音频图还没建好时是 null。 */
export function spectrumBytes(): Uint8Array | null {
  if (!analyser) return null;
  if (freqData.length !== analyser.frequencyBinCount) {
    freqData = new Uint8Array(analyser.frequencyBinCount);
  }
  analyser.getByteFrequencyData(freqData);
  return freqData;
}

/** 原始时域字节，128 是静音中位；画波形与算峰值/RMS 都用它。 */
export function waveformBytes(): Uint8Array | null {
  if (!analyser) return null;
  if (sample.length !== analyser.fftSize) sample = new Uint8Array(analyser.fftSize);
  analyser.getByteTimeDomainData(sample);
  return sample;
}

/** 输出采样率与 AudioContext 状态，电平面板底下一行读数用。 */
export function audioInfo(): { sampleRate: number; state: string } | null {
  if (!ctx) return null;
  return { sampleRate: ctx.sampleRate, state: ctx.state };
}


/**
 * 频谱柱：按对数分箱取峰值，32 根覆盖 40Hz–16kHz。
 *
 * 对数而非线性：音乐的能量绝大多数挤在低频，线性分箱会让右边二十根几乎不动。
 */
export function spectrumBars(count = 32): number[] {
  if (!analyser || !ctx) return [];
  if (freqData.length !== analyser.frequencyBinCount) {
    freqData = new Uint8Array(analyser.frequencyBinCount);
  }
  analyser.getByteFrequencyData(freqData);
  const bins = freqData.length;
  const nyquist = ctx.sampleRate / 2;
  const low = 40;
  const high = 16000;
  const bars: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const from = low * Math.pow(high / low, i / count);
    const to = low * Math.pow(high / low, (i + 1) / count);
    const start = Math.min(bins - 1, Math.max(0, Math.floor((from / nyquist) * bins)));
    const end = Math.min(bins, Math.max(start + 1, Math.ceil((to / nyquist) * bins)));
    let peak = 0;
    for (let bin = start; bin < end; bin += 1) {
      if (freqData[bin] > peak) peak = freqData[bin];
    }
    bars.push(peak / 255);
  }
  return bars;
}

/** 浏览器可能把 context 起在 suspended：第一次手势播放时恢复。 */
export function resumeEq(): void {
  if (ctx && ctx.state === "suspended") void ctx.resume();
}
