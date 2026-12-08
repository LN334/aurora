import type { CSSProperties } from "react";

const D: Record<string, string[]> = {
  home: ["M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z"],
  radio: ["M4 9a8 8 0 0 0 0 6", "M7.5 6.5a12 12 0 0 0 0 11", "M12 12h.01", "M16.5 6.5a12 12 0 0 1 0 11", "M20 9a8 8 0 0 1 0 6"],
  heart: ["M12 20s-7-4.6-7-9.3A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7 3.7C19 15.4 12 20 12 20z"],
  clock: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M12 7v5l3 2"],
  list: ["M4 6h16", "M4 12h10", "M4 18h13"],
  disc: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"],
  user: ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4 21c1.6-3.6 4.4-5.4 8-5.4s6.4 1.8 8 5.4"],
  folder: ["M3 7.5A1.5 1.5 0 0 1 4.5 6h4l2 2.5h8A1.5 1.5 0 0 1 20 10v8a1.5 1.5 0 0 1-1.5 1.5h-14A1.5 1.5 0 0 1 3 18z"],
  search: ["M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z", "M21 21l-4.3-4.3"],
  left: ["M15 5l-7 7 7 7"],
  right: ["M9 5l7 7-7 7"],
  settings: ["M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z", "M19.4 13.5a7.8 7.8 0 0 0 0-3l2-1.5-2-3.4-2.3 1a7.8 7.8 0 0 0-2.6-1.5L14.2 2h-4l-.3 2.6A7.8 7.8 0 0 0 7.3 7L5 6 3 9.4l2 1.5a7.8 7.8 0 0 0 0 3L3 15.4 5 19l2.3-1a7.8 7.8 0 0 0 2.6 1.5l.3 2.5h4l.3-2.5a7.8 7.8 0 0 0 2.6-1.5l2.3 1 2-3.4z"],
  play: ["M8 5.5v13l11-6.5z"],
  pause: ["M8 5h3v14H8z", "M13 5h3v14h-3z"],
  prev: ["M7 5v14", "M19 5.5v13L9 12z"],
  next: ["M17 5v14", "M5 5.5v13L15 12z"],
  volume: ["M11 5 6.5 9H4v6h2.5L11 19z", "M15.5 8.5a5 5 0 0 1 0 7", "M18 6a8.5 8.5 0 0 1 0 12"],
  /* 队列：列表 + 音符（queue_music）。 */
  queue: ["M4 6.5h10", "M4 11.5h10", "M4 16.5h6", "M19 6.2v5.4", "M19 11.6a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"],
  sliders: ["M6 4v16", "M12 4v16", "M18 4v16", "M4 9.5h4", "M10 15h4", "M16 7.5h4"],
  mic: ["M12 15a3.5 3.5 0 0 0 3.5-3.5V6a3.5 3.5 0 1 0-7 0v5.5A3.5 3.5 0 0 0 12 15z", "M5.5 11.5a6.5 6.5 0 0 0 13 0", "M12 18v3"],
  /* 桌面歌词：浮在桌面上的一条文字，不是话筒。 */
  desktopLyric: [
    "M4.5 4h15A1.5 1.5 0 0 1 21 5.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 14.5v-9A1.5 1.5 0 0 1 4.5 4z",
    "M6.5 9h11",
    "M9 12.5h6",
    "M9.5 20h5",
  ],
  volumeMute: ["M11 5 6.5 9H4v6h2.5L11 19z", "M16 9.5l5 5", "M21 9.5l-5 5"],
  expand: ["M4 9V4h5", "M20 15v5h-5", "M15 4h5v5", "M9 20H4v-5"],
  collapse: ["M9 4v5H4", "M15 20v-5h5", "M20 9h-5V4", "M4 15h5v5"],
  minimize: ["M5 12h14"],
  maximize: ["M5 5h14v14H5z"],
  close: ["M6 6l12 12", "M18 6L6 18"],
  comment: ["M5.4 5.6h13.2v9.6H9.6L5.4 18.6z"],
  locate: ["M12 2v3", "M12 19v3", "M2 12h3", "M19 12h3", "M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12z"],
  more: ["M5 12h.01", "M12 12h.01", "M19 12h.01"],
  shuffle: ["M17 4h4v4", "M21 4l-6 6", "M7 20H3v-4", "M3 20l6-6", "M17 20h4v-4", "M21 20l-6-6", "M7 4H3v4", "M3 4l6 6"],
  repeat: ["M17 3l3 3-3 3", "M20 6H8a4 4 0 0 0-4 4", "M7 21l-3-3 3-3", "M4 18h12a4 4 0 0 0 4-4"],
  repeatOne: ["M17 3l3 3-3 3", "M20 6H8a4 4 0 0 0-4 4", "M7 21l-3-3 3-3", "M4 18h12a4 4 0 0 0 4-4", "M11.4 11.1v2.9"],
  /* 顺序播放：列表 + 播放三角（playlist_play），播放器里最常见的那套。 */
  order: ["M3 6h11", "M3 11h11", "M3 16h7", "M17 9.2v5.6l4.6-2.8z"],
};

export type IconName = keyof typeof D;

export function Icon({ name, size = 18, style, filled }: { name: IconName; size?: number; style?: CSSProperties; filled?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke={filled ? "none" : "currentColor"}
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
      aria-hidden
    >
      {D[name].map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}
