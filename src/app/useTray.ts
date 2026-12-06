import { useEffect } from "react";
import { usePlayer } from "../features/player/store";

/**
 * 托盘与任务栏缩略图的命令入口。
 *
 * 主进程不认识播放器状态，所有命令都转给渲染层执行；反过来，播放状态变化时
 * 回推一次，缩略图按钮才能换图标。
 */
export function useTray(): void {
  useEffect(() => {
    const api = window.aurora?.tray;
    if (!api) return;
    return api.onCommand((command) => {
      const player = usePlayer.getState();
      if (command === "toggle") player.toggle();
      else if (command === "next") player.next();
      else player.prev();
    });
  }, []);

  const playing = usePlayer((s) => s.playing);
  useEffect(() => {
    window.aurora?.tray?.setPlaying(playing);
  }, [playing]);
}
