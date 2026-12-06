import type { WallpaperKind } from "./rules";

export type { WallpaperKind };

/** 从哪来：用户添加的目录，还是 Steam 创意工坊。 */
export type WallpaperOrigin = "dir" | "we";

export type WallpaperItem = {
  id: string;
  name: string;
  kind: WallpaperKind;
  size: number;
  origin: WallpaperOrigin;
  /** 预览图（工程自带）；图片壁纸自身就是图，为 null。 */
  previewId: string | null;
  /** video / web 的入口文件。 */
  entryId: string | null;
  /** scene.pkg 的 id，场景壁纸才有。 */
  pkgId: string | null;
};

export type WallpaperConfig = {
  dirs: string[];
  activeId: string | null;
  /** 遮罩浓度 0-100 */
  dim: number;
  /** 模糊半径 px 0-40 */
  blur: number;
};

export type WallpaperState = {
  config: WallpaperConfig;
  items: WallpaperItem[];
};

export const DEFAULT_CONFIG: WallpaperConfig = {
  dirs: [],
  activeId: null,
  dim: 42,
  blur: 20,
};
