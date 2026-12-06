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
 */
export function Cover({
  seed,
  size,
  radius = 12,
  src,
}: {
  seed: string;
  size: number;
  radius?: number;
  src?: string | null;
}) {
  if (src) {
    return (
      <div
        className="cover cover-img"
        style={{ width: size, height: size, borderRadius: radius }}
      >
        <img src={src} alt="" loading="lazy" />
      </div>
    );
  }

  return (
    <div
      className="cover"
      style={{ width: size, height: size, borderRadius: radius, background: coverBackground(seed) }}
    />
  );
}
