import { SOURCE_LABEL, type SourceId, type Track } from "../library/model";
import { useSettings } from "../settings/store";
import { candidatesOf } from "../library/candidates";
import { useView } from "../../app/view";
import { usePlayer, type NoticeInfo } from "./store";
import { loadLast } from "./persist";
import { applyEq, attachEq, remoteUrl, resumeEq } from "./eq";

const RATES = [0.75, 1, 1.25, 1.5, 2];

let playbackRate = 1;

/**
 * 音频引擎。一个 <audio> 单例，跟着 store 走。
 *
 * 取流走 provider 通道：按设置里的平台优先级逐家试，第一家有地址就用它。
 */
let el: HTMLAudioElement | null = null;
let loadingFor: string | null = null;

/**
 * 进度用 rAF 推，而不是等 timeupdate（它每秒才来四次，进度条看着一跳一跳）。
 * 变化小于千分之一就不写 store，免得每帧都触发整页重渲染。
 */
let progressRaf = 0;
function startProgressLoop() {
  if (progressRaf) return;
  if (document.hidden) return;
  let lastPaint = 0;
  const step = (now: number) => {
    progressRaf = 0;
    const a = el;
    if (!a || a.paused || document.hidden || !a.duration || !Number.isFinite(a.duration)) return;
    if (now - lastPaint >= 32) {
      const p = a.currentTime / a.duration;
      if (Math.abs(p - usePlayer.getState().progress) > 0.001) {
        usePlayer.getState().setProgress(p);
      }
      lastPaint = now;
    }
    progressRaf = requestAnimationFrame(step);
  };
  progressRaf = requestAnimationFrame(step);
}

function stopProgressLoop() {
  if (!progressRaf) return;
  cancelAnimationFrame(progressRaf);
  progressRaf = 0;
}

function audio(): HTMLAudioElement {
  if (el) return el;
  const a = new Audio();
  a.preload = "auto";
  /*
   * 均衡器要吃 Web Audio，而跨域源一接进图就只剩静音（不报错，最难查）。
   * 所以音频统一走本地代理（aurora-remote:），顺带把 crossOrigin 打开。
   */
  a.crossOrigin = "anonymous";
  attachEq(a);
  applyEq();
  a.addEventListener("timeupdate", () => {
    if (!a.duration || !Number.isFinite(a.duration)) return;
    usePlayer.getState().setProgress(a.currentTime / a.duration);
  });
  a.addEventListener("ended", () => {
    const st = usePlayer.getState();
    if (st.repeat === "one") {
      /* 单曲循环：不换曲，就地回到开头。播放键状态不变，所以得自己重启播放。 */
      a.currentTime = 0;
      st.setProgress(0);
      void a.play().catch(() => undefined);
      return;
    }
    st.onEnded();
  });
  a.addEventListener("play", startProgressLoop);
  a.addEventListener("pause", stopProgressLoop);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopProgressLoop();
    else if (!a.paused) startProgressLoop();
  });
  a.addEventListener("error", () => {
    usePlayer.getState().pause();
  });
  el = a;
  startProgressLoop();
  // 调试口子：--eval 探针要看真实播放状态
  (window as unknown as { __audio?: HTMLAudioElement }).__audio = a;
  return a;
}

/**
 * 把逐家失败的原因说成一句人话。
 *
 * 同一首歌几家都取不到时，只说最后一家的原因会误导人（「酷狗要登录」
 * 听起来像酷狗独有的问题，其实是三家都没登录），所以登录类的失败合并说。
 */
function explain(failures: { provider: SourceId; message: string }[]): NoticeInfo | null {
  if (failures.length === 0) return null;
  const login = failures.filter((f) => f.message.includes("登录"));
  if (login.length >= 2) {
    const names = login.map((f) => SOURCE_LABEL[f.provider]).join("、");
    return {
      text: `${names}需登录后播放`,
      tone: "warn",
      action: { label: "去登录", onClick: () => useView.getState().setView("account") },
    };
  }
  return { text: failures[failures.length - 1].message, tone: "error" };
}

export async function loadTrack(track: Track): Promise<boolean> {
  if (!track.id) return false;
  const a = audio();
  const api = window.aurora?.provider;
  if (!api) return false;

  const candidates = candidatesOf(track);
  if (candidates.length === 0) return false;

  loadingFor = track.id;
  let url: string | null = null;
  let level: string | null = null;
  let sourceProvider: string | null = null;
  const failures: { provider: SourceId; message: string }[] = [];

  /* 下载过的先读本地文件：断网也能放，且不必再向平台要地址。 */
  const local = await window.aurora?.download?.local(track.id).catch(() => null);
  if (local) {
    url = local;
    level = "本地";
    sourceProvider = "local";
  }

  for (const c of candidates) {
    if (url) break;
    const res = await api.call<{ url: string; level?: string }>(c.provider, "stream", [
      c.nativeId,
      { title: track.title, artist: track.artist }
    ]);
    if (loadingFor !== track.id) return false;
    if (res.ok && res.data.url) {
      url = res.data.url;
      level = res.data.level ?? null;
      sourceProvider = c.provider;
      break;
    }
    if (!res.ok) failures.push({ provider: c.provider as SourceId, message: res.message });
  }
  if (!url) {
    /* 点了没声必须有解释：是版权下架、需要登录，还是网络 */
    usePlayer.getState().setNotice(explain(failures) ?? { text: "暂时无法获取音源", tone: "error" });
    usePlayer.getState().pause();
    return false;
  }

  /* 设置页承诺「播放条显示实际拿到的档位」，档位就从这里带出去 */
  usePlayer.getState().setQuality(level, sourceProvider ?? undefined);
  a.src = /^https?:/i.test(url) ? remoteUrl(url) : url;
  a.playbackRate = playbackRate;
  a.currentTime = 0;

  /*
   * 接着上次的位置放。
   *
   * 只在「恢复出来的那一首」上做：用户主动点别的歌是从头开始的，
   * 而启动时 store 已经把这歌设成当前曲目，progress 也一并恢复过。
   */
  const saved = loadLast();
  if (saved && saved.track.id === track.id && saved.progress > 0.01) {
    const restore = () => {
      if (!a.duration || !Number.isFinite(a.duration)) return;
      a.currentTime = saved.progress * a.duration;
      usePlayer.getState().setProgress(saved.progress);
    };
    if (a.readyState >= 1) restore();
    else a.addEventListener("loadedmetadata", restore, { once: true });
  } else {
    usePlayer.getState().setProgress(0);
  }

  if (usePlayer.getState().playing) playAudio();
  return true;
}

/**
 * 换档重取流。
 *
 * 音质是取流参数，换档只能向平台重新要一次地址；进度与播放状态由这里接管，
 * 不让 loadTrack 的重置把它抹掉。
 */
export async function reloadStream(track: Track): Promise<boolean> {
  const a = audio();
  const at = a.currentTime;
  const wasPlaying = usePlayer.getState().playing;
  const ok = await loadTrack(track);
  if (!ok) return false;
  const restore = () => {
    if (at > 0.2 && Number.isFinite(a.duration) && a.duration > 0) {
      a.currentTime = Math.min(at, Math.max(0, a.duration - 0.5));
      usePlayer.getState().setProgress(a.currentTime / a.duration);
    }
    if (wasPlaying) playAudio();
  };
  if (a.readyState >= 1) restore();
  else a.addEventListener("loadedmetadata", restore, { once: true });
  return true;
}

/** 设置里的目标音量。淡入淡出期间真实 volume 从别处追上来。 */
let targetVolume = 0.8;
let fadeTimer: number | null = null;

function fadeTo(to: number, ms: number): void {
  const a = audio();
  if (fadeTimer !== null) window.clearInterval(fadeTimer);
  if (ms <= 0) {
    a.volume = to;
    return;
  }
  const from = a.volume;
  const started = performance.now();
  fadeTimer = window.setInterval(() => {
    const t = Math.min(1, (performance.now() - started) / ms);
    a.volume = Math.min(1, Math.max(0, from + (to - from) * t));
    if (t >= 1) {
      if (fadeTimer !== null) window.clearInterval(fadeTimer);
      fadeTimer = null;
    }
  }, 16);
}

const crossfadeOn = () => useSettings.getState().value.crossfade;

export function playAudio(): void {
  const a = audio();
  /* context 可能起在 suspended，第一次播放时恢复，否则图里没有信号 */
  resumeEq();
  if (crossfadeOn()) {
    a.volume = 0;
    void a
      .play()
      .then(() => fadeTo(targetVolume, 260))
      .catch(() => undefined);
    return;
  }
  void a.play().catch(() => undefined);
}

export function pauseAudio(): void {
  const a = audio();
  if (crossfadeOn() && !a.paused) {
    fadeTo(0, 180);
    window.setTimeout(() => {
      // 180ms 内用户可能又点了播放，这一下就不再暂停
      if (!usePlayer.getState().playing) a.pause();
    }, 190);
    return;
  }
  a.pause();
}

/** ratio ∈ [0,1] */
export function setVolume(v: number): void {
  targetVolume = Math.min(1, Math.max(0, v));
  if (crossfadeOn()) fadeTo(targetVolume, 220);
  else audio().volume = targetVolume;
}

/** 倍速。切歌不重置 —— 连着听一个语速才符合预期。 */
export function setRate(rate: number): void {
  playbackRate = RATES.includes(rate) ? rate : 1;
  audio().playbackRate = playbackRate;
}

export function nextRate(current: number): number {
  const at = RATES.indexOf(current);
  return RATES[(at + 1) % RATES.length] ?? 1;
}

export function seekAudio(ratio: number): void {
  const a = audio();
  if (!a.duration || !Number.isFinite(a.duration)) return;
  a.currentTime = Math.max(0, Math.min(1, ratio)) * a.duration;
  usePlayer.getState().setProgress(Math.max(0, Math.min(1, ratio)));
}
