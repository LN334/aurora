import { useEffect, useRef, useState } from "react";
import type { SceneInstance } from "webwallgl";

type Props = {
  pkgId: string;
  /** 场景加载失败或首帧未到时垫一张静态预览。 */
  fallback: string;
};

/** Wallpaper Engine 场景壁纸：把 scene.pkg 的字节交给 webwallgl 用 WebGL2 画出来。 */
export function WeScene({ pkgId, fallback }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let inst: SceneInstance | null = null;
    let dead = false;
    setFailed(false);

    void (async () => {
      try {
        const url = window.aurora?.wallpaper.urlFor(pkgId) ?? "";
        const res = await fetch(url);
        if (!res.ok) throw new Error("pkg " + res.status);
        const bytes = new Uint8Array(await res.arrayBuffer());
        const ww = await import("webwallgl");
        if (dead) return;
        inst = await ww.mount(host, {
          source: ww.bytesSource(bytes, undefined, pkgId),
          fit: "cover",
          volume: 0,
        });
        if (dead) {
          void inst.destroy();
          inst = null;
        }
      } catch {
        if (!dead) setFailed(true);
      }
    })();

    return () => {
      dead = true;
      const cur = inst;
      inst = null;
      if (cur) void cur.destroy();
    };
  }, [pkgId]);

  return (
    <div
      className="wallpaper-we"
      ref={hostRef}
      style={failed && fallback ? { backgroundImage: 'url("' + fallback + '")' } : undefined}
    />
  );
}
