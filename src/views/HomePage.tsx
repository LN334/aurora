import { useEffect, useState } from "react";
import { Cover, coverHue } from "../ui/Cover";
import { DiscWall } from "../ui/DiscWall";
import { TrackList } from "../ui/TrackList";
import { Icon, type IconName } from "../ui/Icon";

import { useDiscover, useCatalog } from "../features/catalog/store";
import { trackFromProvider } from "../features/library/fromProvider";
import { useCollectedAlbums } from "../features/library/collections";
import type { ProviderTrack } from "../bridge/env";
import type { SourceId, Track } from "../features/library/model";
import { usePlayer } from "../features/player/store";
import { useView } from "../app/view";
import { useSettings } from "../features/settings/store";

function greeting(): string {
  const h = new Date().getHours();
  if (h < 6) return "夜深了";
  if (h < 11) return "早上好";
  if (h < 14) return "中午好";
  if (h < 18) return "下午好";
  return "晚上好";
}

type Card = {
  id: string;
  title: string;
  sub: string;
  cover?: string | null;
  /** 平台歌单、推荐专辑这类混排条目：这张卡来自哪几家。 */
  sources?: SourceId[];
  onOpen?: () => void;
  onPlay?: () => void;
};

function Shelf({
  title,
  items,
  shuffle = false,
  onMore,
}: {
  title: string;
  items: Card[];
  shuffle?: boolean;
  onMore: () => void;
}) {
  const [turn, setTurn] = useState(0);
  const shown = turn === 0 ? items : [...items.slice(turn), ...items.slice(0, turn)];

  return (
    <section className="shelf">
      <div className="shelf-head">
        <h2>{title}</h2>
        <button
          className="shelf-more"
          onClick={shuffle ? () => setTurn((t) => (t + 2) % Math.max(items.length, 1)) : onMore}
        >
          {shuffle ? "换一批" : "查看全部"}
        </button>
      </div>
      <div className="shelf-row">
        {shown.map((it) => (
          <article className="card" key={it.id} onClick={it.onOpen}>
            <div className="card-cover">
              <Cover seed={it.title} src={it.cover} size={168} radius={10} badges={it.sources} />
              {it.onPlay ? (
                <button
                  className="card-play"
                  aria-label="播放"
                  onClick={(e) => {
                    e.stopPropagation();
                    it.onPlay?.();
                  }}
                >
                  <Icon name="play" size={15} style={{ marginLeft: 2 }} />
                </button>
              ) : null}
            </div>
            <div className="card-title">{it.title}</div>
            <div className="card-sub">{it.sub}</div>
          </article>
        ))}
      </div>
    </section>
  );
}

export function HomePage() {
  const setView = useView((s) => s.setView);
  const openDetail = useView((s) => s.openDetail);
  const playTrack = usePlayer((s) => s.playTrack);
  const likes = usePlayer((s) => s.likes);
  const recentList = usePlayer((s) => s.recent);
  const enabledPlatforms = useSettings((s) => s.value.enabledProviders);

  const initCatalog = useCatalog((s) => s.init);
  const playlists = useCatalog((s) => s.playlists);
  const myPlaylists = useCatalog((s) => s.myPlaylists);
  const albums = useCatalog((s) => s.albums);
  const collected = useCollectedAlbums();
  const { songs: fresh } = useDiscover("newsongs", 12);

  useEffect(() => {
    initCatalog();
  }, [initCatalog]);

  /* 今日推荐取当日第一张推荐歌单的曲目：匿名也能拿到，且封面是真图 */
  const [daily, setDaily] = useState<Track[]>([]);
  const [dailyName, setDailyName] = useState("");
  const topPlaylist = playlists[0];
  useEffect(() => {
    const topId = topPlaylist ? topPlaylist.id.slice(topPlaylist.id.indexOf(":") + 1) : "";
    let alive = true;
    let timer = 0;

    /* 上游偶发 502 / 超时：重试两次再算了，不然首页会一直显示兜底的「最近上新」 */
    const load = async (attempt: number) => {
      const api = window.aurora?.provider;
      if (!api) return;
      /* 登录后先要当日推荐；未登录时上游给空数组，退回第一张推荐歌单的曲目 */
      const recRes = await api.call<ProviderTrack[]>("netease", "dailyRecommend", []);
      if (!alive) return;
      if (recRes.ok && recRes.data.length > 0) {
        setDaily(recRes.data.map(trackFromProvider).slice(0, 30));
        setDailyName("每日推荐");
        return;
      }
      if (!topId) return;
      const res = await api.call<{ playlist: { name: string }; tracks: ProviderTrack[] }>(
        "netease",
        "playlist",
        [topId],
      );
      if (!alive) return;
      if (!res.ok) {
        if (attempt < 2) timer = window.setTimeout(() => void load(attempt + 1), 900);
        return;
      }
      const list = res.data.tracks.map(trackFromProvider).slice(0, 30);
      if (list.length === 0) return;
      setDaily(list);
      setDailyName(res.data.playlist?.name ?? topPlaylist?.name ?? "");
    };

    void load(0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [topPlaylist]);

  /* 封面墙 = 今日推荐那批，点中间那张就放它 */
  const isDaily = daily.length > 0;
  const wall = isDaily ? daily : fresh;
  const dailyTiles = wall.map((t) => {
    const hue = 202 + (coverHue(t.title) % 96);
    return {
      key: t.id,
      label: t.title + " · " + t.artist,
      cover: t.cover,
      tint: [
        "radial-gradient(120% 90% at 20% 6%, rgba(255,255,255,.34), transparent 54%)",
        `linear-gradient(152deg, hsl(${hue} 64% 54%), hsl(${(hue + 22) % 360} 56% 27%))`,
      ].join(","),
    };
  });

  /* 三张快捷卡的数字与封面都来自真状态：喜欢过几首、真播过几首、这次取到几个歌单 */
  const quickAll: {
    key: string;
    title: string;
    sub: string;
    icon: IconName;
    view: "liked" | "recent" | "playlists" | "collected";
    cover?: string | null;
  }[] = [
    {
      key: "liked",
      title: "我喜欢的音乐",
      sub: likes.length > 0 ? `${likes.length} 首` : "暂无喜欢的歌",
      icon: "heart",
      view: "liked",
      cover: likes[0]?.cover,
    },
    {
      key: "recent",
      title: "最近播放",
      sub: recentList.length > 0 ? `${recentList.length} 首` : "暂无播放记录",
      icon: "clock",
      view: "recent",
      cover: recentList[0]?.cover,
    },
    {
      key: "playlists",
      title: "我的歌单",
      sub: myPlaylists.length > 0 ? `${myPlaylists.length} 个` : "登录后同步",
      icon: "list",
      view: "playlists",
      cover: myPlaylists[0]?.cover,
    },
    {
      key: "collected",
      title: "收藏专辑",
      sub: collected.length > 0 ? `${collected.length} 张` : "登录后同步",
      icon: "disc",
      view: "collected",
      cover: collected[0]?.cover,
    },
  ];

  /* 没有启用任何平台时不摆「推荐歌单」这张空卡 */
  const quick = enabledPlatforms.length > 0 ? quickAll : quickAll.filter((q) => q.key !== "playlists");

  return (
    <div className="page">
      <div className="page-kicker">Aurora / Today</div>
      <h1 className="page-title">{greeting()}</h1>

      {daily.length > 0 && (
        <section className="hero">
        <div className="hero-copy">
          <div className="hero-kicker">每日推荐</div>
          <div className="hero-title">{isDaily ? "今日推荐" : "最近上新"}</div>
          <div className="hero-sub">
            {wall.length > 0
              ? wall.length + " 首 · " + (isDaily ? dailyName : "网易云")
              : "加载中"}
          </div>
          <div className="hero-acts">
            <button
              className="hero-play"
              onClick={() => {
                if (wall[0]) playTrack(wall[0]);
              }}
            >
              <Icon name="play" size={15} style={{ marginLeft: 2 }} />
              播放
            </button>
          </div>
        </div>
          <DiscWall
            tiles={dailyTiles}
            onPlay={(i) => {
              if (wall[i]) playTrack(wall[i]);
            }}
          />
        </section>
      )}

      <section className="quick-row" data-count={quick.length}>
        {quick.map(({ key, title, sub, icon, view, cover }) => (
          <button className="quick" key={key} data-quick={key} onClick={() => setView(view)}>
            <span className={cover ? "quick-mark has-cover" : "quick-mark"}>
              {cover ? (
                <>
                  <img src={cover} alt="" loading="lazy" />
                  <span className="quick-mark-icon">
                    <Icon name={icon} size={11} />
                  </span>
                </>
              ) : (
                <Icon name={icon} size={17} />
              )}
            </span>
            <span className="quick-meta">
              <span className="quick-title">{title}</span>
              <span className="quick-sub">{sub}</span>
            </span>
            <Icon name="right" size={15} />
          </button>
        ))}
      </section>

      {playlists.length > 0 && (
        <Shelf
          title="平台歌单"
          items={playlists.slice(0, 12).map((p) => ({
            id: p.id,
            title: p.name,
            sub: p.count + " 首",
            sources: [p.source],
            cover: p.cover,
            onOpen: () => openDetail({ kind: "playlist", id: p.id, name: p.name }),
          }))}
          shuffle
          onMore={() => setView("playlists")}
        />
      )}

      {albums.length > 0 && (
        <Shelf
          title="推荐专辑"
          items={albums.slice(0, 12).map((a) => ({
            id: a.id,
            title: a.name,
            sub: a.artist,
            sources: a.sources ?? [a.source],
            cover: a.cover,
            onOpen: () => openDetail({ kind: "album", id: a.id, name: a.name }),
          }))}
          shuffle
          onMore={() => setView("albums")}
        />
      )}

      {fresh.length > 0 && (
        <section className="shelf">
          <div className="shelf-head">
            <h2 className="shelf-title">最近新歌</h2>
          </div>
          <TrackList tracks={fresh.slice(0, 8)} onPlay={playTrack} onOpen={openDetail} />
        </section>
      )}

      {recentList.length > 0 ? (
        <Shelf
          title="最近听过"
          items={recentList.slice(0, 12).map((r) => ({
            id: r.id,
            title: r.title,
            sub: r.artist,
            cover: r.cover,
            onPlay: () => playTrack(r),
          }))}
          onMore={() => setView("recent")}
        />
      ) : null}
    </div>
  );
}
