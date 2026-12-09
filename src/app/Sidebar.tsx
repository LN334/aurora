import { Icon, type IconName } from "../ui/Icon";
import { useView, type SettingsSection, type View } from "./view";
import { usePlatformLikes } from "../features/library/likes";
import { usePlayer } from "../features/player/store";
import { useCatalog } from "../features/catalog/store";
import { useLocal } from "../features/local/store";
import { useChrome } from "./chrome";

type Item = { icon: IconName; label: string; view: View; count?: number };

const top: Item[] = [
  { icon: "home", label: "现在", view: "home" },
  { icon: "list", label: "排行榜", view: "rank" },
];



const settingsNav: { key: SettingsSection; label: string }[] = [
  { key: "appearance", label: "外观" },
  { key: "playback", label: "播放" },
  { key: "sources", label: "音源" },
  { key: "hotkeys", label: "快捷键" },
  { key: "about", label: "关于" },
];



export function Sidebar() {
  const view = useView((s) => s.view);
  const setView = useView((s) => s.setView);
  const section = useView((s) => s.section);
  const setSection = useView((s) => s.setSection);
  const roaming = usePlayer((s) => s.roaming);
  const setRoam = usePlayer((s) => s.setRoam);
  const platformLikes = usePlatformLikes((s) => s.tracks);
  /* 喜欢只算平台账号里的红心：本机文件没有「喜欢」这件事，混进来数字就对不上列表 */
  const likedCount = platformLikes.length;
  const recent = usePlayer((s) => s.recent);
  const catalog = useCatalog();
  const localTracksCount = useLocal((s) => s.tracks.length);
  /* 顶栏收起来以后，搜索得有个看得见的入口：点了滑下顶栏并把光标放进去。 */
  const requestSearchFocus = useChrome((s) => s.requestSearchFocus);

  /* 计数尽量真：有了就显示，没有就不显示，不拿假数字撑场面 */
  const count = (n: number) => (n > 0 ? n : undefined);

  const mine: Item[] = [
    { icon: "heart", label: "我喜欢的", view: "liked", count: count(likedCount) },
    { icon: "clock", label: "最近播放", view: "recent", count: count(recent.length) },
  ];

  const shelf: Item[] = [
    { icon: "list", label: "歌单", view: "playlists", count: count(catalog.myPlaylists.length) },
    { icon: "disc", label: "专辑", view: "albums", count: count(catalog.albums.length) },
    { icon: "user", label: "艺人", view: "artists", count: count(catalog.artists.length) },
    { icon: "folder", label: "本机", view: "local", count: count(localTracksCount) },
  ];

  if (view === "settings") {
    return (
      <nav className="sidebar">
        <button className="side-back" onClick={() => setView("home")}>
          <span className="side-back-arrow">‹</span>
          返回
        </button>
        <div className="side-group">
          <div className="side-label">设置</div>
          {settingsNav.map((it) => (
            <button
              key={it.key}
              data-section={it.key}
              className={"side-item" + (section === it.key ? " active" : "")}
              onClick={() => setSection(it.key)}
            >
              {it.label}
            </button>
          ))}
        </div>
      </nav>
    );
  }

  const row = (it: Item) => (
    <button
      key={it.label}
      className={"side-item" + (view === it.view ? " active" : "")}
      onClick={() => setView(it.view)}
    >
      <span className="side-ico">
        <Icon name={it.icon} size={17} />
      </span>
      {it.label}
      {it.count ? <span className="side-count">{it.count}</span> : null}
    </button>
  );

  return (
    <nav className="sidebar">
      <div className="side-group side-search-group">
        <button className="side-item side-search" onClick={requestSearchFocus}>
          <span className="side-ico">
            <Icon name="search" size={17} />
          </span>
          搜索
          <span className="side-kbd">Ctrl K</span>
        </button>
      </div>

      <div className="side-group">
        {top.map(row)}

        <button
          className={"side-item side-roam" + (roaming ? " live" : "")}
          onClick={() => setRoam(!roaming)}
        >
          <span className="side-ico">
            <Icon name="radio" size={17} />
          </span>
          漫游
          {roaming ? <span className="side-dot" /> : null}
        </button>

        {mine.map(row)}
      </div>

      <div className="side-group">
        <div className="side-label">库</div>
        {shelf.map(row)}
      </div>

      <div className="sidebar-foot">
        <button
          className={"side-item" + (view === "account" ? " active" : "")}
          onClick={() => setView("account")}
        >
          <span className="side-ico">
            <Icon name="user" size={17} />
          </span>
          账号
        </button>
        <button className="side-item" onClick={() => setView("settings")}>
          <span className="side-ico">
            <Icon name="settings" size={17} />
          </span>
          设置
        </button>
      </div>
    </nav>
  );
}
