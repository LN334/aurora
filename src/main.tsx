import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./app/ErrorBoundary";
import { hideSplash, splashHeld, startSplashFilm } from "./features/boot/splash";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/app.css";
import "./styles/home.css";
import "./styles/library.css";
import "./styles/now.css";
import "./styles/settings.css";
import "./styles/account.css";
import "./styles/welcome.css";
import "./styles/sources.css";
import "./styles/eq.css";
import "./styles/comments.css";

/* 开屏在 index.html 里就已经在画了。
   揭幕有两道保险：界面挂载后的 effect（App 里调 hideSplash），
   以及这里的硬兜底——哪怕渲染直接抛错，也不会把开屏永远留在屏幕上。 */
const shownAt = performance.now();
const MIN_MS = 260;

if (!splashHeld) {
  window.setTimeout(() => {
    window.setTimeout(hideSplash, Math.max(0, MIN_MS - (performance.now() - shownAt)));
  }, 0);
  /* 兜底 1400ms：比「界面挂载」晚，正常启动永远用不到它。 */
  window.setTimeout(hideSplash, 1400);
}

startSplashFilm();

/* 渲染层的异常写进主进程那份日志。用户看到的只是白屏或没反应，
   而「哪个页面、什么错」只有这一层知道。 */
function report(scope: string, message: string) {
  try {
    void window.aurora?.app?.log(scope, message);
  } catch {
    /* 日志通道不可用时不要连着抛 */
  }
}

window.addEventListener("error", (event) => {
  report("renderer", (event.error && event.error.stack) || event.message || "unknown error");
});
window.addEventListener("unhandledrejection", (event) => {
  const reason = event.reason;
  report("renderer", reason instanceof Error ? reason.stack || reason.message : String(reason));
});
window.aurora?.app?.version().then((v) => report("renderer", "boot version=" + v));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
