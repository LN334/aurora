import { SOURCE_LABEL, type SourceId, type Track } from "../library/model";
import { useSettings } from "../settings/store";
import { candidatesOf } from "../library/candidates";
import { useView } from "../../app/view";
import { usePlayer, type NoticeInfo } from "./store";
import { loadLast } from "./persist";
import { applyEq, attachEq, remoteUrl, resumeEq } from "./eq";
import { clearWarm, resolveStream } from "./stream";
import { prefetchNext } from "./prefetch";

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
 * 已经就绪到能真的出声的那首。换 src 时清空。
 * error 事件在换源途中也会来，只有「就绪之后突然坏掉」才算这首歌坏了。
 */
let readyFor: string | null = null;

/**
 * 连播的淡出淡入时长。设置里那个开关说的就是「连续播放时」——
 * 手动切歌不淡，用户点下一首要的是立刻换歌，不是等一秒。
 */
const CROSSFADE_MS = 900;

/** 下一次连播换源后要不要淡入、淡多久。手动切歌留 0。 */
let fadeInNext = 0;

/** 淡出等待中的定时器；用户中途暂停或换歌时清掉。 */
let fadeOutTimer = 0;

/** 加载看门狗：src 就绪了但一直不出声的流，不能干等。 */
let watchdog = 0;
/** 断流多久才提示「缓冲中」：太短会在正常起播时闪一下。 */
const BUFFER_HINT_MS = 420;

/** 断流多久就当这条地址废了：一直转着环等不到声音，比直接换下一首更难受。 */
const STALL_GIVE_UP_MS = 20000;

/** 已经为这一首宽限过一次：只宽限一次，真坏源该跳还是跳。 */
let gracedFor: string | null = null;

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
    /*
     * 试听片段只有几十秒，放到头时这首歌其实还没唱完。
     * 不吭声就跳下一首，用户只会觉得「歌突然没了」，所以先把原因说出来。
     */
    const wasTrial = st.trial;
    if (wasTrial) {
      st.setNotice({
        text: "试听片段已放完，完整版需要平台会员",
        tone: "info",
        action: { label: "去登录", onClick: () => useView.getState().setView("account") },
      });
      st.setTrial(false);
    }
    /* 试听片段别拿去单曲循环：那不是循环一首歌，是循环半首歌。 */
    if (st.repeat === "one" && !wasTrial) {
      /* 单曲循环：不换曲，就地回到开头。播放键状态不变，所以得自己重启播放。 */
      a.currentTime = 0;
      st.setProgress(0);
      void a.play().catch(() => undefined);
      return;
    }
    /*
     * 试听片段播完不是「自然结束」，用户会以为播放器坏了。
     * 说一句再往下走，别让 30 秒的断尾看起来像 bug。
     */
    if (st.trial) {
      st.setNotice({ text: "这首只有试听片段，完整版需要平台会员", tone: "warn" });
    }
    /*
     * 连播淡出。单例 audio 做不了两首重叠，只能是「淡出 → 换源 → 淡入」，
     * 中间那一小段静音跟旧版 0.7.0 的做法一样。
     */
    if (crossfadeOn() && st.playing) {
      const endedId = st.track.id;
      /*
       * 淡出这 900ms 别空等：顺手问下一首的地址。
       * 真正换曲时地址已在手（stream.ts 的 warm 缓存），静音缝就只剩切源那一下。
       */
      prefetchNext();
      fadeTo(0, CROSSFADE_MS);
      if (fadeOutTimer) window.clearTimeout(fadeOutTimer);
      fadeOutTimer = window.setTimeout(() => {
        fadeOutTimer = 0;
        const now = usePlayer.getState();
        /*
         * 淡出这半秒里用户可能自己点了暂停或别的歌：
         * 那就当作「手动切歌」，不推进也不加淡入，音量还回去。
         */
        if (!now.playing || now.track.id !== endedId) {
          fadeInNext = 0;
          a.volume = targetVolume;
          return;
        }
        now.onEnded();
        const after = usePlayer.getState();
        if (!after.playing) {
          /* 列表到头：onEnded 只把 playing 置 false，不会再走淡入。 */
          fadeInNext = 0;
          a.volume = targetVolume;
          return;
        }
        /* 只有真的换了曲目才淡入；单曲循环不经过这里。 */
        if (after.track.id !== endedId) fadeInNext = CROSSFADE_MS;
      }, CROSSFADE_MS + 60);
      return;
    }
    st.onEnded();
  });
  /*
   * 缓冲：网一慢声音就断了，可界面还写着「正在播放」，用户只会以为播放器坏了。
   * 等一会儿还没恢复才提示——起播与跳转时的正常缓冲不该闪一下环；
   * 一有声音立刻收掉，恢复到能连续出声才算真的好了。
   */
  let bufferTimer = 0;
  let stallTimer = 0;
  const holdBuffer = () => {
    if (bufferTimer) return;
    bufferTimer = window.setTimeout(() => {
      bufferTimer = 0;
      if (el?.paused !== false) return;
      usePlayer.getState().setBuffering(true);
      /* 再等下去也没用：按坏源处理，换一首比干等强。 */
      if (!stallTimer) {
        stallTimer = window.setTimeout(() => {
          stallTimer = 0;
          const s = usePlayer.getState();
          if (!s.buffering) return;
          s.setBuffering(false);
          s.markBadTrack("音源中断太久，已跳过");
        }, STALL_GIVE_UP_MS);
      }
    }, BUFFER_HINT_MS);
  };
  const clearBuffer = () => {
    if (bufferTimer) {
      window.clearTimeout(bufferTimer);
      bufferTimer = 0;
    }
    if (stallTimer) {
      window.clearTimeout(stallTimer);
      stallTimer = 0;
    }
    if (usePlayer.getState().buffering) usePlayer.getState().setBuffering(false);
  };
  a.addEventListener("waiting", holdBuffer);
  a.addEventListener("stalled", holdBuffer);
  a.addEventListener("playing", clearBuffer);
  a.addEventListener("canplay", clearBuffer);
  a.addEventListener("emptied", clearBuffer);
  a.addEventListener("pause", clearBuffer);

  a.addEventListener("play", startProgressLoop);
  a.addEventListener("pause", stopProgressLoop);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopProgressLoop();
    else if (!a.paused) startProgressLoop();
  });
  /*
   * 坏源不闷头停住，也不像旧版那样连跳六首才说话。
   * 换源途中（loadingFor 还是这首）的 error 是副产品，忽略。
   */
  a.addEventListener("error", () => {
    const st = usePlayer.getState();
    const id = st.track.id;
    if (!id || !st.playing) return;
    if (loadingFor === id || readyFor !== id) return;
    readyFor = null;
    st.markBadTrack("这首歌放不出来（" + explainMediaError(a) + "）");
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
  /* 超时是网络/上游的事，说出台具体是这家挂了会误导人 */
  const timeouts = failures.filter((f) => f.message.includes("响应超时"));
  if (timeouts.length >= 2) {
    return { text: "音源响应超时，检查网络后再试", tone: "warn" };
  }
  return { text: failures[failures.length - 1].message, tone: "error" };
}

/** 浏览器给的媒体错误码说人话。 */
function explainMediaError(a: HTMLAudioElement): string {
  const code = a.error?.code;
  if (code === 1) return "播放被中止";
  if (code === 2) return "网络中断";
  if (code === 3) return "解码失败";
  if (code === 4) return "地址失效或格式不支持";
  return "未知原因";
}

/** 地址到手、src 换了，但就是不出声的那种流不会报 error，只能自己数秒。 */
const WATCHDOG_MS = 15000;

function armWatchdog(id: string): void {
  if (watchdog) window.clearTimeout(watchdog);
  watchdog = window.setTimeout(() => {
    watchdog = 0;
    const st = usePlayer.getState();
    if (readyFor === id || !st.playing || st.track.id !== id) return;
    /*
     * 字节已经在进来、只是还没到 canplay：这是网慢，不是源坏。
     * 再宽限一轮，别把慢网当坏源跳过去。
     */
    const a = audio();
    if (gracedFor !== id && (a.readyState >= 1 || a.buffered.length > 0)) {
      gracedFor = id;
      armWatchdog(id);
      return;
    }
    st.markBadTrack("这首歌加载超时，已跳过");
  }, WATCHDOG_MS);
}

export async function loadTrack(track: Track): Promise<boolean> {
  if (!track.id) return false;
  const a = audio();
  if (!window.aurora?.provider) return false;
  if (candidatesOf(track).length === 0) return false;

  loadingFor = track.id;
  readyFor = null;
  gracedFor = null;
  /* 取流可能要几秒（问地址 + 探针），这期间界面得看得出在忙。 */
  usePlayer.getState().setLoading(true);
  /* 换曲时上一首的缓冲环不该留在新歌上。 */
  usePlayer.getState().setBuffering(false);
  if (watchdog) {
    window.clearTimeout(watchdog);
    watchdog = 0;
  }
  /*
   * 本地下载 → 按平台优先级逐家问地址。每家都有超时、整首有总预算，
   * 这一段全在 resolveStream 里：上游卡住时不能一直等。
   */
  const resolved = await resolveStream(track, { isStale: () => loadingFor !== track.id });
  if (resolved.stale) {
    /* 被切歌打断：新那首会自己把 loading 置真，别在这里清掉造成闪烁。 */
    if (loadingFor === track.id) {
      loadingFor = null;
      usePlayer.getState().setLoading(false);
    }
    return false;
  }

  if (!resolved.url) {
    /* 点了没声必须有解释：是版权下架、需要登录，还是网络 */
    const st = usePlayer.getState();
    st.setTrial(false);
    const why = explain(resolved.failures);
    if (why?.action) {
      /* 登录类失败：跳下一首也是白跳，停在原地给个去登录的入口。 */
      st.setNotice(why);
      st.pause();
    } else {
      /* 版权/假流/超时：按坏源处理，能跳就跳；连着两首都坏才停下来把原因说清楚。 */
      st.markBadTrack(why?.text ?? "暂时无法获取音源");
    }
    fadeInNext = 0;
    a.volume = targetVolume;
    if (loadingFor === track.id) {
      loadingFor = null;
      st.setLoading(false);
    }
    return false;
  }

  const st = usePlayer.getState();
  /* 地址是真的：连续失败计数清零，试听标记跟着这一首走 */
  st.clearBadStreak();
  /* 设置页承诺「播放条显示实际拿到的档位」，档位就从这里带出去 */
  st.setQuality(resolved.level, resolved.provider ?? undefined);
  st.setTrial(resolved.trial);
  /*
   * 上一首停在「放不出来 + 重试」的提示要撤掉，否则新歌正常播着还挂着错误。
   * 但只撤带动作的那种：「已跳到下一首」这类信息得留几秒，用户才知道刚才发生了什么。
   */
  if (st.notice?.action) st.setNotice(null);

  a.src = /^https?:/i.test(resolved.url) ? remoteUrl(resolved.url) : resolved.url;
  a.playbackRate = playbackRate;
  a.currentTime = 0;

  const markReady = () => {
    if (loadingFor === track.id) readyFor = track.id;
  };
  if (a.readyState >= 1) markReady();
  else a.addEventListener("loadedmetadata", markReady, { once: true });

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

  if (usePlayer.getState().playing) {
    playAudio();
    armWatchdog(track.id);
    /*
     * 连播淡入：上一个 ended 时记下的时长在这里兑现。
     * 手动切歌时 fadeInNext 是 0，直接按目标音量出声。
     */
    const fadeIn = fadeInNext;
    fadeInNext = 0;
    if (fadeIn > 0) {
      a.volume = 0;
      fadeTo(targetVolume, fadeIn);
    }
  } else {
    fadeInNext = 0;
    /* 淡出后用户自己停了，音量要还回去，否则下次播放是哑的。 */
    a.volume = targetVolume;
  }
  /* 取流结束：之后 error / 看门狗看到 loadingFor 为空，才知道这已经是「在播的那首」。 */
  if (loadingFor === track.id) {
    loadingFor = null;
    usePlayer.getState().setLoading(false);
  }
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
  /* 换档不是连播，别把上一次连播剩下的淡入带进来。 */
  fadeInNext = 0;
  /* 换了档地址就不一样：留着旧档那份会让「换档」变成原地不动。 */
  clearWarm();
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

/**
 * 起停不参与淡化。
 *
 * 设置里那个开关说的是「连续播放时淡入淡出」：手动切歌直接换，点暂停直接停，
 * 否则开关关着也会有淡、开关开着切歌也淡，两处语义互相打脸（旧版踩过）。
 * 淡入只发生在连播路径上，由 loadTrack 自己收尾。
 */
export function playAudio(): void {
  const a = audio();
  /*
   * 没有可用地址时直接 play() 只会静默失败：界面写着「正在播放」，耳朵里什么也没有。
   * 上一首取流失败后再点播放走的就是这条路，所以这里老老实实重新取一次。
   */
  if (!a.src || a.error) {
    const st = usePlayer.getState();
    if (st.track?.id) {
      void loadTrack(st.track);
      return;
    }
    st.pause();
    return;
  }
  /* context 可能起在 suspended，第一次播放时恢复，否则图里没有信号 */
  resumeEq();
  void a.play().catch(() => undefined);
}

export function pauseAudio(): void {
  audio().pause();
}

/** ratio ∈ [0,1] */
export function setVolume(v: number): void {
  targetVolume = Math.min(1, Math.max(0, v));
  /* 音量本身的平滑与开关无关：直接跳变会「啪」一声，这是防止爆音，不是淡化。 */
  fadeTo(targetVolume, 220);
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
