import { useEffect, useRef, type ReactNode } from "react";
import { Topbar } from "./app/Topbar";
import { SearchPalette } from "./app/SearchPalette";
import { Sidebar } from "./app/Sidebar";
import { Playbar } from "./app/Playbar";
import { Notice } from "./ui/Notice";
import { useView } from "./app/view";
import { useAudioSync } from "./features/player/useAudioSync";
import { useHotkeys } from "./features/player/useHotkeys";
import { useTray } from "./app/useTray";
import { usePlaybarState } from "./app/usePlaybarState";
import { LyricBridge } from "./app/LyricBridge";
import { markUiReady, markWarmDone, splashHeld } from "./features/boot/splash";
import { warmUp } from "./features/boot/warmup";
import { useSettings } from "./features/settings/store";
import { usePlayer } from "./features/player/store";
import { useCommentPanel } from "./app/commentPanel";
import { CommentPanel } from "./ui/CommentPanel";
import { useLocal } from "./features/local/store";
import { Wallpaper } from "./features/wallpaper/Wallpaper";
import { usePlatformLikes } from "./features/library/likes";
import { useCatalog } from "./features/catalog/store";
import { useWallpaper } from "./features/wallpaper/store";
import { HomePage } from "./views/HomePage";
import { NowPage } from "./views/NowPage";
import { PlaylistsPage } from "./views/PlaylistsPage";
import { AlbumsPage } from "./views/AlbumsPage";
import { ArtistsPage } from "./views/ArtistsPage";
import { LocalPage } from "./views/LocalPage";
import { CollectedAlbumsPage } from "./views/CollectedAlbumsPage";
import { RankingPage } from "./views/RankingPage";
import { LikedPage } from "./views/LikedPage";
import { RecentPage } from "./views/RecentPage";
import { SettingsPage } from "./views/SettingsPage";
import { AccountPage } from "./views/AccountPage";
import { DetailPage } from "./views/DetailPage";
import { SearchPage } from "./views/SearchPage";
import { WelcomePage } from "./views/WelcomePage";

export default function App() {
  const init = useWallpaper((s) => s.init);
  const initSettings = useSettings((s) => s.init);
  const initLocal = useLocal((s) => s.init);
  const view = useView((s) => s.view);
  const detail = useView((s) => s.detail);
  const reduceMotion = useSettings((s) => s.value.reduceMotion);
  const defaultRate = useSettings((s) => s.value.defaultRate);
  const settingsReady = useSettings((s) => s.ready);
  const defaultRateApplied = useRef(false);
  const onboarded = useSettings((s) => s.value.onboarded);
  const enabledProviders = useSettings((s) => s.value.enabledProviders);
  const setNotice = usePlayer((s) => s.setNotice);
  const setView = useView((s) => s.setView);
  const refreshLikes = usePlatformLikes((s) => s.refresh);
  useAudioSync();
  useHotkeys();
  useTray();

  useEffect(() => {
    void init();
    void initSettings();
    void initLocal();
  }, [init, initSettings, initLocal]);

  /*
   * 揭幕交给开屏那边的调度：这里只报「界面就绪」，再把预热跑起来。
   * 设置回来之后才算就绪——首次启动要按 onboarded 决定画引导页还是主界面，
   * 早报一下会闪一帧首页再被盖成引导页。设置只是一个 IPC，几毫秒。
   */
  useEffect(() => {
    if (!settingsReady || splashHeld) return;
    markUiReady();
    /* 引导页不需要任何数据，别为它多等一轮接口。 */
    if (!onboarded) {
      markWarmDone();
      return;
    }
    void warmUp().finally(markWarmDone);
  }, [settingsReady, onboarded]);

  /* 默认倍速只在本次启动应用一次：播放中在播放条上改的临时倍速不要被设置盖回去。 */
  useEffect(() => {
    if (!settingsReady || defaultRateApplied.current) return;
    defaultRateApplied.current = true;
    usePlayer.getState().setRate(defaultRate);
  }, [settingsReady, defaultRate]);

  /*
   * 一家在线平台都没启用时说一句，并给一个出口。
   * 只在本次启动说一次——用户明确选了「稍后再选」之后，不该每次切页都弹。
   */
  const nudged = useRef(false);
  useEffect(() => {
    if (!settingsReady || !onboarded) return;
    if (enabledProviders.length > 0 || nudged.current) return;
    nudged.current = true;
    setNotice({
      text: "尚未启用任何在线平台",
      action: { label: "去设置", onClick: () => setView("settings") },
    });
  }, [settingsReady, onboarded, enabledProviders, setNotice, setView]);

  /* 「我喜欢的」= 各平台喜欢 + 本地红心；启用平台变了要重新取一次。 */
  const enabledKey = enabledProviders.join(",");
  useEffect(() => {
    if (!settingsReady || !onboarded) return;
    void refreshLikes();
  }, [settingsReady, onboarded, enabledKey, refreshLikes]);

  /* 目录同理：开关变了要重拉，否则关掉的平台还挂在首页与库里。首次挂载由页面自己 init。 */
  const catalogRefresh = useCatalog((s) => s.refresh);
  const catalogFirst = useRef(true);
  useEffect(() => {
    if (!settingsReady || !onboarded) return;
    if (catalogFirst.current) {
      catalogFirst.current = false;
      return;
    }
    catalogRefresh();
  }, [settingsReady, onboarded, enabledKey, catalogRefresh]);

  /* 播放条的收起交给样式按 data 属性走，这里只把状态算出来挂上去。
     顶栏的 data 属性由 Topbar 自己写——它一开一合就重渲整个 App 的话，首页那一片卡片会卡。 */
  const playbarState = usePlaybarState();

  /* 设置没回来之前什么都不画（开屏还盖着），免得 onboarded 的初值 false 让引导页闪一下。 */
  if (!settingsReady) return null;
  if (!onboarded) return <WelcomePage />;

  let page = <HomePage />;
  if (view === "now") page = <NowPage />;
  else if (view === "rank") page = <RankingPage />;
  else if (view === "playlists") page = <PlaylistsPage />;
  else if (view === "albums") page = <AlbumsPage />;
  else if (view === "artists") page = <ArtistsPage />;
  else if (view === "collected") page = <CollectedAlbumsPage />;
  else if (view === "local") page = <LocalPage />;
  else if (view === "liked") page = <LikedPage />;
  else if (view === "recent") page = <RecentPage />;
  else if (view === "settings") page = <SettingsPage />;
  else if (view === "account") page = <AccountPage />;
  else if (view === "search") page = <SearchPage />;

  if (detail) page = <DetailPage detail={detail} />;

  /* 切页要有过渡，但过渡不能是可见性的前提：窗口被遮挡时动画不推进，兜底定时器放行。 */
  const stageKey = view + "|" + (detail ? detail.kind + ":" + (detail.id ?? detail.name ?? "") : "");

  return (
    <div
      className={"app" + (view === "now" && !detail ? " is-now" : "")}
      data-motion={reduceMotion ? "off" : "on"}
      data-playbar={playbarState}
    >
      <Wallpaper />
      <div className="paper" />
      <Topbar />
      <Sidebar />
      <main className="main">
        <PageStage stageKey={stageKey} motion={!reduceMotion}>
          {page}
        </PageStage>
      </main>
      <LyricBridge />
      <Playbar />
      <CommentShell />
      <SearchPalette />
      <Notice />
    </div>
    );
}

/**
 * 切页过渡：同步置首帧、强制 reflow、再放行，绕开 React 批处理把两态合并；
 * 420ms 后无条件钉到终态，窗口被遮挡导致动画不推进时也不会停在半透明。
 */
function PageStage({ stageKey, motion, children }: { stageKey: string; motion: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    /* 换页先把列表滚回顶部：.main 是同一个滚动容器，内容换了滚动位置却还留在半路，
       切过去会直接落在新页的中段（内容短的话被夹到末尾），看着像页面没加载好。 */
    const scroller = el.closest(".main");
    if (scroller) scroller.scrollTop = 0;
    if (!motion) {
      el.style.transition = "none";
      el.style.opacity = "1";
      el.style.transform = "none";
      return;
    }
    el.style.transition = "none";
    el.style.opacity = "0";
    el.style.transform = "translateY(7px)";
    void el.offsetWidth;
    el.style.transition = "";
    el.style.opacity = "1";
    el.style.transform = "none";
    const timer = window.setTimeout(() => {
      el.style.transition = "none";
      el.style.opacity = "1";
      el.style.transform = "none";
    }, 420);
    return () => window.clearTimeout(timer);
  }, [stageKey, motion]);
  return (
    <div ref={ref} className="stage">
      {children}
    </div>
  );
}

/** 评论面板挂在这里：播放条与播放页都只负责切换开关。 */
function CommentShell() {
  const open = useCommentPanel((s) => s.open);
  const setOpen = useCommentPanel((s) => s.setOpen);
  const track = usePlayer((s) => s.track);
  if (!open) return null;
  return <CommentPanel track={track} onClose={() => setOpen(false)} />;
}
