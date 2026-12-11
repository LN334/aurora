import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./app/ErrorBoundary";
import { scheduleSplashFallback, startSplashFilm } from "./features/boot/splash";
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
   揭幕交给 features/boot/splash 里的调度：界面就绪 + 预热收工，且至少停留 1.6s，
   慢网络到 3.6s 也放人。这里的定时器是最后一道保险——哪怕渲染直接抛错，
   也不会把开屏永远留在屏幕上。 */
scheduleSplashFallback();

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
