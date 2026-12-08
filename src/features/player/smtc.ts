import { seekAudio } from "./engine";
import { usePlayer } from "./store";

/**
 * 原生系统媒体控件（Windows SMTC）的渲染层一端。
 *
 * 主进程负责与 .NET helper 通信；这里只做两件事：
 * 1. 把 store 里与媒体控件有关的状态推过去（换曲、播放/暂停、随机、循环、倍速）；
 * 2. 接住系统发来的按钮、拖动、倍速、随机、循环请求，落回 store。
 *
 * Chromium 的 navigator.mediaSession 在 mediaSession.ts 里那一套已经不再调用：
 * 两套同时注册会让系统里出现两个会话，按钮还可能落到没启用的那个上。
 */

type SmtcWire = {
  title: string;
  artist: string;
  album: string;
  cover: string | null;
  status: "playing" | "paused" | "stopped";
  canPlay: boolean;
  canPause: boolean;
  canNext: boolean;
  canPrev: boolean;
  shuffle: boolean;
  repeat: "off" | "all" | "one";
  rate: number;
};

type SmtcEvent =
  | { t: "button"; button: string }
  | { t: "seek"; position: number }
  | { t: "rate"; rate: number }
  | { t: "shuffle"; enabled: boolean }
  | { t: "repeat"; mode: "off" | "all" | "one" }
  | { t: "ready" }
  | { t: "error"; message: string };

let started = false;
let lastKey = "";

function snapshot(): SmtcWire {
  const s = usePlayer.getState();
  const track = s.track;
  const multi = s.queue.length > 1;
  return {
    title: track.title || "未知歌曲",
    artist: track.artist || "",
    album: track.album || "",
    cover: track.cover ?? null,
    status: s.playing ? "playing" : "paused",
    canPlay: true,
    canPause: true,
    canNext: multi,
    canPrev: multi,
    shuffle: s.shuffle,
    repeat: s.repeat,
    rate: s.rate,
  };
}

function push(force = false): void {
  const api = window.aurora?.smtc;
  if (!api) return;
  const state = snapshot();
  const key = [
    state.title,
    state.artist,
    state.album,
    state.status,
    state.shuffle,
    state.repeat,
    state.rate,
    state.cover ?? "",
  ].join("|");
  if (!force && key === lastKey) return;
  lastKey = key;
  api.report(state);
}

function skip(seconds: number): void {
  const state = usePlayer.getState();
  const duration = state.track.duration;
  if (!duration) return;
  const next = state.progress * duration + seconds;
  seekAudio(Math.max(0, Math.min(1, next / duration)));
}

function onEvent(event: SmtcEvent): void {
  const player = usePlayer.getState();
  if (event.t === "button") {
    switch (event.button) {
      case "Play":
        player.play();
        break;
      case "Pause":
        player.pause();
        break;
      case "Stop":
        player.pause();
        seekAudio(0);
        break;
      case "Next":
        player.next();
        break;
      case "Previous":
        player.prev();
        break;
      case "FastForward":
        skip(10);
        break;
      case "Rewind":
        skip(-10);
        break;
      default:
        break;
    }
    return;
  }
  if (event.t === "seek") {
    const duration = player.track.duration;
    if (duration > 0) seekAudio(Math.max(0, Math.min(1, event.position / duration)));
    return;
  }
  if (event.t === "rate") {
    player.setRate(event.rate);
    return;
  }
  if (event.t === "shuffle") {
    player.setShuffle(event.enabled);
    return;
  }
  if (event.t === "repeat") {
    player.setRepeat(event.mode);
  }
}

export function bindSmtc(): void {
  if (started) return;
  const api = window.aurora?.smtc;
  if (!api) return;
  started = true;
  api.onEvent(onEvent);
  usePlayer.subscribe(() => push());
  push(true);
}
