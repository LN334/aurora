import { useEffect } from "react";
import { loadTrack, pauseAudio, playAudio, seekAudio, setRate, setVolume } from "./engine";
import { prefetchNext } from "./prefetch";
import { bindSmtc } from "./smtc";
import { applyEq } from "./eq";
import { saveLast } from "./persist";
import { useSettings } from "../settings/store";
import { usePlayer } from "./store";

/**
 * 把 store 的状态接到 <audio> 上：换曲取流，播放/暂停联动，
 * 界面发来的跳转与静音也在这里落地。
 * 取流是异步的，所以真正的 play() 由 engine 在 src 就绪后自己补。
 */
export function useAudioSync() {
  const track = usePlayer((s) => s.track);
  const playing = usePlayer((s) => s.playing);
  const seekTo = usePlayer((s) => s.seekTo);
  const muted = usePlayer((s) => s.muted);
  const volume = useSettings((s) => s.value.volume);
  const remember = useSettings((s) => s.value.rememberPosition);
  const rate = usePlayer((s) => s.rate);
  const eqEnabled = useSettings((s) => s.value.eqEnabled);
  const eqGains = useSettings((s) => s.value.eqGains);

  useEffect(() => {
    void loadTrack(track);
  }, [track]);

  /*
   * 下一首预取：等当前这首解析完地址、开始出声再动手，免得两条取流同时抢带宽。
   * 只预取一首（顺序播放的下一首），随机与单曲循环不预取。
   */
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(prefetchNext, 1200);
    return () => window.clearTimeout(timer);
  }, [track, playing]);

  useEffect(() => {
    setVolume(muted ? 0 : volume);
  }, [volume, muted]);

  useEffect(() => {
    setRate(rate);
  }, [rate, track]);

  /* 开关或某一段一动就把新曲线推给滤波器；关掉时每段归零。 */
  useEffect(() => {
    applyEq();
  }, [eqEnabled, eqGains]);

  useEffect(() => {
    if (playing) playAudio();
    else pauseAudio();
  }, [playing, track]);

  /* 界面拖进度 / 下一首归零：消费一次就清掉，免得重复跳。 */
  useEffect(() => {
    if (seekTo === null) return;
    seekAudio(seekTo);
    usePlayer.getState().clearSeek();
  }, [seekTo]);

  /* 记住位置：切曲先落一次，之后每 5 秒落一次进度。 */
  useEffect(() => {
    if (!remember) return;
    const s = usePlayer.getState();
    saveLast(s.track, s.progress);
  }, [remember, track]);

  useEffect(() => {
    if (!remember) return;
    const timer = window.setInterval(() => {
      const s = usePlayer.getState();
      saveLast(s.track, s.progress);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [remember]);

  /* 系统媒体控制：接一次就够，之后的状态变化由它自己订阅 store。 */
  useEffect(() => {
    bindSmtc();
  }, []);
}
