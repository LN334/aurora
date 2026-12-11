import { prefetchDiscover, useCatalog } from "../catalog/store";
import { prefetchCollectedAlbums } from "../library/collections";

let task: Promise<void> | null = null;

/**
 * 开屏期间的预热：首页与库页要等的几个接口先替它们取回来。
 *
 * 只放在这里、不塞进各页面 —— 页面自己那条路照旧，命中缓存就直接画，
 * 所以预热失败等于没预热，页面仍会自己取一次，不会因为预热挂了而空白。
 * 「我的喜欢」不在这里：App 启动时本来就会取（平台开关变了还得重取）。
 * 只等首页真正要的两件（推荐歌单、最近新歌），其余各自后台补。
 */
export function warmUp(): Promise<void> {
  if (task) return task;
  task = (async () => {
    /* 专辑页那份缓存不压开屏：目录里已经顺手拉了收藏专辑，这里只是再暖一层 */
    void prefetchCollectedAlbums().catch(() => {});
    await Promise.allSettled([useCatalog.getState().init(), prefetchDiscover("newsongs", 36)]);
  })();
  return task;
}
