import { providerLogo } from "./ProviderLogo";
import { sizedCover } from "./coverUrl";

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function coverHue(seed: string): number {
  return hash(seed) % 360;
}

/** 没有封面图时的色场：左上高光 + 右下暗角 + 双色相渐变 */
export function coverBackground(seed: string): string {
  const h = hash(seed);
  const a = h % 360;
  const b = (a + 46 + (h % 54)) % 360;
  return [
    "radial-gradient(120% 90% at 18% 8%, rgba(255,255,255,.30), transparent 52%)",
    "radial-gradient(90% 80% at 88% 92%, rgba(0,0,0,.55), transparent 60%)",
    `linear-gradient(145deg, hsl(${a} 62% 42%), hsl(${b} 58% 19%))`,
  ].join(",");
}

/**
 * 封面。有真实图就用图，没有就用色场占位（渐变 + 噪点）。
 * 在线平台的封面一律是 https，CSP 已放行。
 *
 * badges 是平台来源角标。角标放在外层 wrap 上而不是内层圆角容器里：
 * 艺人是圆封面（overflow: hidden），图标贴进去会被圆裁掉一半。
 */
export function Cover({
  seed,
  size,
  radius = 12,
  src,
  badges,
}: {
  seed: string;
  size: number;
  radius?: number;
  src?: string | null;
  badges?: string[];
}) {
  /* fromProvider 已统一升 https，这里再兜一层：直接拿 provider 封面传进来的调用点不会漏。 */
  const original = src && src.startsWith("http://") ? "https://" + src.slice(7) : src;
  /*
   * 按实际画出来的尺寸要图：平台默认给原始大图，3000 方一张就是 36MB 解码内存。
   * 缩放失败（图床不认这个参数）时 onError 退回原地址，封面不会变成破图。
   */
  const dpr = typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1);
  const image = sizedCover(original, size * dpr);
  const logos = (badges ?? []).map((id) => providerLogo(id)).filter((u): u is string => Boolean(u));
  const badge = size >= 150 ? 24 : size >= 90 ? 18 : 14;
  const inset = size >= 90 ? 8 : 5;

  return (
    <div className="cover-wrap" style={{ width: size, height: size }}>
      <div
        className={"cover" + (image ? " cover-img" : "")}
        style={{
          width: "100%",
          height: "100%",
          borderRadius: radius,
          ...(image ? {} : { background: coverBackground(seed) }),
        }}
      >
        {image ? (
          <img
            src={image}
            alt=""
            loading="lazy"
            decoding="async"
            onError={(event) => {
              const el = event.currentTarget;
              if (original && el.src !== original) el.src = original;
            }}
          />
        ) : null}
      </div>
      {logos.length > 0 ? (
        <span className="cover-badges" style={{ right: inset, bottom: inset, gap: badge >= 18 ? 3 : 2 }}>
          {logos.map((url) => (
            <img key={url} src={url} width={badge} height={badge} alt="" draggable={false} />
          ))}
        </span>
      ) : null}
    </div>
  );
}
