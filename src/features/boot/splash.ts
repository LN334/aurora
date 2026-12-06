/* 开屏遮罩的收尾：谁先到谁来收（界面挂载后 / 定时兜底），重复调用是空操作。 */
const SPLASH_ID = "splash";
const FADE_MS = 260;

export function hideSplash(): void {
  const el = document.getElementById(SPLASH_ID);
  if (!el || el.classList.contains("is-gone")) return;
  el.classList.add("is-gone");
  window.setTimeout(() => el.remove(), FADE_MS);
}

/* --splash-hold 只给截图用，正常启动不会带。 */
export const splashHeld = new URLSearchParams(location.search).has("splashHold");


/* 开屏视频：等首帧画完、界面挂载之后再播——它不该和启动那几百毫秒抢 CPU。
   播不动就停在 poster 上，揭幕从不依赖它。 */
export function startSplashFilm(delayMs = 240): void {
  const el = document.getElementById("splash-film") as HTMLVideoElement | null;
  if (!el) return;
  window.setTimeout(() => {
    const p = el.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  }, delayMs);
}
