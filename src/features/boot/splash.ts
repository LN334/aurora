/* 开屏遮罩的收尾：谁先到谁来收（界面挂载后 / 定时兜底），重复调用是空操作。 */
const SPLASH_ID = "splash";
/* 与 index.html 里 #splash 的 transition 时长对齐；短于它会在淡出中途把节点删掉。 */
const FADE_MS = 380;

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
export function startSplashFilm(delayMs = 380): void {
  const el = document.getElementById("splash-film") as HTMLVideoElement | null;
  if (!el) return;
  window.setTimeout(() => {
    const p = el.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  }, delayMs);
}

/* ── 揭幕调度 ───────────────────────────────────────────────
   以前是「设置回来就揭」，最快两百多毫秒，开屏动画刚起头就没了；
   现在是两道闸：界面就绪 + 预热收工，且至少停留 MIN_VISIBLE，
   慢网络最多撑到 MAX_VISIBLE 就放人，不让开屏变成等待室。 */
const SHOWN_AT = performance.now();
const MIN_VISIBLE = 1600;
const MAX_VISIBLE = 3600;
let uiReady = false;
let warmDone = false;
let revealed = false;

function tryReveal(): void {
  if (revealed || splashHeld || !uiReady) return;
  const elapsed = performance.now() - SHOWN_AT;
  if (elapsed < MIN_VISIBLE) {
    window.setTimeout(tryReveal, MIN_VISIBLE - elapsed);
    return;
  }
  if (!warmDone && elapsed < MAX_VISIBLE) {
    window.setTimeout(tryReveal, MAX_VISIBLE - elapsed);
    return;
  }
  revealed = true;
  hideSplash();
}

/** 界面已画出（React 挂载 + 设置到齐）。 */
export function markUiReady(): void {
  if (uiReady) return;
  uiReady = true;
  tryReveal();
}

/** 预热结束（或决定不预热，例如首次引导页）。 */
export function markWarmDone(): void {
  if (warmDone) return;
  warmDone = true;
  tryReveal();
}

/** 兜底：谁都忘了通知时，到点也把开屏收掉。 */
export function scheduleSplashFallback(): void {
  window.setTimeout(tryReveal, MAX_VISIBLE + 40);
}
