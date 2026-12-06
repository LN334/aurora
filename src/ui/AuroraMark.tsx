/**
 * 品牌标识：只画「A」主体，不带底板。
 *
 * 之前用的是打包图标那张 256 的位图，它自带深色圆角底；
 * 在 19px 下抠图边缘会留一圈脏边，所以这里直接用路径画。
 */
export function AuroraMark({ size = 19 }: { size?: number }) {
  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      role="img"
      aria-label="Aurora"
    >
      <defs>
        <linearGradient id="aurora-mark-stroke" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.5" stopColor="#d8d2ff" />
          <stop offset="1" stopColor="#7fe7ff" />
        </linearGradient>
      </defs>
      <path
        d="M7.4 25.4 16 6.6l8.6 18.8"
        fill="none"
        stroke="url(#aurora-mark-stroke)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11.5 19.1h9"
        fill="none"
        stroke="url(#aurora-mark-stroke)"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}
