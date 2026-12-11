import { useEffect, useRef, type CSSProperties } from "react";
import { useWallpaper } from "./store";
import { WeScene } from "./WeScene";

export function Wallpaper() {
  const config = useWallpaper((s) => s.config);
  const items = useWallpaper((s) => s.items);
  const active = items.find((i) => i.id === config.activeId);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const sync = () => {
      const video = videoRef.current;
      if (!video) return;
      if (document.hidden) {
        if (!video.paused) void video.pause();
      } else {
        void video.play().catch(() => undefined);
      }
    };
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => document.removeEventListener("visibilitychange", sync);
  }, [active?.entryId]);

  const urlOf = (id: string | null) =>
    id && window.aurora ? window.aurora.wallpaper.urlFor(id) : "";

  const style = {
    "--wp-dim": config.dim,
    "--wp-blur": config.blur + "px",
  } as CSSProperties;

  const preview = active ? urlOf(active.previewId) : "";

  return (
    <div className="wallpaper" style={style} data-wp-blur={config.blur > 0 ? "on" : "off"} aria-hidden>
      {active?.kind === "scene" && active.pkgId ? (
        <WeScene key={active.pkgId} pkgId={active.pkgId} fallback={preview} />
      ) : active?.kind === "video" && active.entryId ? (
        <video
          key={active.entryId}
          ref={videoRef}
          className="wallpaper-media"
          src={urlOf(active.entryId)}
          autoPlay
          muted
          loop
          playsInline
        />
      ) : active?.kind === "image" ? (
        <div className="wallpaper-media" style={{ backgroundImage: 'url("' + urlOf(active.id) + '")' }} />
      ) : preview ? (
        <div className="wallpaper-media" style={{ backgroundImage: 'url("' + preview + '")' }} />
      ) : (
        <div className="wallpaper-fallback" />
      )}
      <div className="wallpaper-veil" />
    </div>
  );
}
