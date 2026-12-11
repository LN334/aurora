import { useEffect } from "react";
import { usePlayer } from "./store";
import { useSettings } from "../settings/store";
import { useChrome } from "../../app/chrome";
import { useView } from "../../app/view";

/** 焦点在输入框里时，所有快捷键都让位（不然空格打不出来）。 */
function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable;
}

/** 搜索面板有自己的按键（↑ ↓ 选行），面板内的按键不让全局快捷键抢。 */
function inSearch(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el?.closest?.(".search-palette");
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/**
 * 全局播放快捷键。桌面播放器没这个会显得很「网页」：
 * 空格暂停、左右切歌、上下调音量、L 红心、M 静音。
 */
export function useHotkeys(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      /*
       * 带修饰键的两组先处理：Ctrl+K 和 Alt+←/→ 是外壳级的动作，
       * 焦点在输入框里也该能用（顶栏收起后，搜索只能靠它唤出来）。
       * Ctrl+K 在浮层已经开着时是关，符合「一个键进出」的习惯。
       */
      if (e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey && e.code === "KeyK") {
        e.preventDefault();
        useChrome.getState().toggleSearch();
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === "ArrowLeft" || e.code === "ArrowRight")) {
        e.preventDefault();
        const view = useView.getState();
        if (e.code === "ArrowLeft") view.back();
        else view.forward();
        return;
      }
      if (typing(e.target) || inSearch(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const p = usePlayer.getState();
      const settings = useSettings.getState();

      switch (e.code) {
        case "Space":
          e.preventDefault();
          p.toggle();
          break;
        case "ArrowRight":
          e.preventDefault();
          p.next();
          break;
        case "ArrowLeft":
          e.preventDefault();
          p.prev();
          break;
        case "ArrowUp":
          e.preventDefault();
          settings.patch({ volume: clamp(settings.value.volume + 0.05) });
          break;
        case "ArrowDown":
          e.preventDefault();
          settings.patch({ volume: clamp(settings.value.volume - 0.05) });
          break;
        case "KeyL":
          p.like(p.track);
          break;
        case "KeyM":
          p.toggleMute();
          break;
        default:
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
