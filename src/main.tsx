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

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
