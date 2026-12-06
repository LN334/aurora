import { seekAudio } from "./engine";
import type { Track } from "../library/model";
import { usePlayer } from "./store";

/**
 * 系统媒体控制（Windows 的 SMTC、macOS 的 Now Playing）。
 *
 * 没有这一层时，音量弹窗里是空白的，键盘与耳机上的媒体键也落不到应用上——
 * 这两件事都是系统读 `navigator.mediaSession` 的结果，不取决于窗口是否在前台。
 */

let started = false;
let lastPositionAt = 0;

function metadataOf(track: Track): MediaMetadata {
  const artwork = track.cover
    ? [{ src: track.cover, sizes: "512x512", type: "image/jpeg" }]
    : [];
  return new MediaMetadata({
    title: track.title,
    artist: track.artist,
    album: track.album,
    artwork,
  });
}

/**
 * 进度条需要 duration，上游偶尔给 0；给 0 时 setPositionState 会抛错，
 * 所以这一层把异常吃掉，宁可没有进度条也不要打断播放。
 */
function syncPosition(progress: number, rate: number, duration: number, force: boolean): void {
  const now = Date.now();
  if (!force && now - lastPositionAt < 900) return;
  lastPositionAt = now;
  if (!duration || !Number.isFinite(duration)) return;
  try {
    navigator.mediaSession.setPositionState({
      duration,
      playbackRate: rate,
      position: Math.max(0, Math.min(duration, progress * duration)),
    });
  } catch {
    /* 时长为 0 或负值：跳过这一帧 */
  }
}

export function bindMediaSession(): void {
  if (started) return;
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
  started = true;

  const ms = navigator.mediaSession;
  ms.metadata = metadataOf(usePlayer.getState().track);

  const on = (action: MediaSessionAction, handler: MediaSessionActionHandler) => {
    try {
      ms.setActionHandler(action, handler);
    } catch {
      /* 个别 Chromium 版本不认 seekto，缺一条不影响其余 */
    }
  };

  const skip = (seconds: number) => {
    const state = usePlayer.getState();
    const duration = state.track.duration;
    if (!duration) return;
    seekAudio(Math.max(0, Math.min(1, (state.progress * duration + seconds) / duration)));
  };

  on("play", () => usePlayer.getState().play());
  on("pause", () => usePlayer.getState().pause());
  on("stop", () => {
    usePlayer.getState().pause();
    seekAudio(0);
  });
  on("previoustrack", () => usePlayer.getState().prev());
  on("nexttrack", () => usePlayer.getState().next());
  on("seekbackward", (details) => skip(-(details.seekOffset ?? 10)));
  on("seekforward", (details) => skip(details.seekOffset ?? 10));
  on("seekto", (details) => {
    const state = usePlayer.getState();
    if (details.seekTime === undefined || !state.track.duration) return;
    seekAudio(details.seekTime / state.track.duration);
  });

  usePlayer.subscribe((state, prev) => {
    if (state.track !== prev.track) {
      ms.metadata = metadataOf(state.track);
      syncPosition(state.progress, state.rate, state.track.duration, true);
    }
    if (state.playing !== prev.playing) {
      ms.playbackState = state.playing ? "playing" : "paused";
    }
    if (state.progress !== prev.progress || state.rate !== prev.rate) {
      syncPosition(state.progress, state.rate, state.track.duration, false);
    }
  });

  ms.playbackState = usePlayer.getState().playing ? "playing" : "paused";
}
