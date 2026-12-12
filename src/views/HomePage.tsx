import { useEffect, useRef, useState, type RefObject } from "react";
import { Cover, coverHue } from "../ui/Cover";
import { DiscWall } from "../ui/DiscWall";
import { TrackList } from "../ui/TrackList";
import { TrackSkeleton } from "../ui/TrackSkeleton";
import { Icon, type IconName } from "../ui/Icon";
import { sizedCover } from "../ui/coverUrl";

import { useDiscover, useCatalog } from "../features/catalog/store";
import { trackFromProvider } from "../features/library/fromProvider";
import { useCollectedAlbums } from "../features/library/collections";
import { usePlatformLikes } from "../features/library/likes";
import type { ProviderTrack } from "../bridge/env";
import type { Playlist, SourceId, Track } from "../features/library/model";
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

/**
 * 横条要自己接管两条输入。
 *
 * 鼠标只有一个竖滚轮：浏览器把 deltaY 交给页面滚动，横条原地不动，人就会以为「滑不了」。
 * 这里把竖滚转成 scrollLeft，并支持按住拖动——拖过 4px 就吞掉那一次点击，免得顺手开了卡片。
 */
function useStripScroll(ref: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      if (Math.abs(dy) <= Math.abs(e.deltaX)) return;
      if (el.scrollWidth - el.clientWidth <= 0) return;
      e.preventDefault();
      el.scrollLeft += dy;
    };
    el.addEventListener("wheel", onWheel, { passive: false });

    let fromX = 0;
    let fromLeft = 0;
    let dragging = false;
    let suppress = false;
    const onClick = (e: MouseEvent) => {
      if (!suppress) return;
      suppress = false;
      e.stopPropagation();
      e.preventDefault();
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      fromX = e.clientX;
      fromLeft = el.scrollLeft;
      dragging = false;
    };
    const onMove = (e: PointerEvent) => {
      if (!fromX) return;
      const dx = e.clientX - fromX;
      if (!dragging && Math.abs(dx) < 4) return;
      dragging = true;
      el.classList.add("is-dragging");
      el.scrollLeft = fromLeft - dx;
    };
    const onUp = () => {
      if (!fromX) return;
      fromX = 0;
      el.classList.remove("is-dragging");
      if (dragging) {
        suppress = true;
        window.setTimeout(() => {
          suppress = false;
        }, 400);
      }
      dragging = false;
    };
    el.addEventListener("click", onClick, true);
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("click", onClick, true);
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [ref]);
}

/**
 * 推荐专辑不排封面墙：歌单已经是铺满的方卡，专辑再排一堵分不出谁是谁；
 * 也不排纵向列表，下面是「最近新歌」。这里用一行横向滑动的窄卡，换一种节奏。
 */
function AlbumStrip({ items, onMore }: { items: Card[]; onMore: () => void }) {
  const strip = useRef<HTMLDivElement | null>(null);
  useStripScroll(strip);
  return (
    <section className="shelf">
      <div className="shelf-head">
        <h2 className="shelf-title">推荐专辑</h2>
        <button className="shelf-more" data-more="albums" onClick={onMore}>
          换一批
        </button>
      </div>
      <div className="alb-strip" ref={strip}>
        {items.map((it) => (
          <button className="alb-tile" key={it.id} onClick={it.onOpen}>
            <Cover seed={it.title} src={it.cover} size={132} radius={9} badges={it.sources} />
            <span className="alb-tile-name">{it.title}</span>
            <span className="alb-tile-sub">{it.sub}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function Shelf({
  title,
  items,
  shuffle = false,
  moreTag,
  onMore,
  padTo = 0,
}: {
  title: string;
  items: Card[];
  shuffle?: boolean;
  /* 调试截图要点到具体那一个「换一批」，页面里有好几个 .shelf-more。 */
  moreTag?: string;
  onMore: () => void;
  /*
   * 补到几格。平台一回多一回少，卡片数一变整块高度就跟着变，
   * 下面的内容会往上顶一截。这里用看不见的占位格把行数钉住。
   */
  padTo?: number;
}) {
  return (
    <section className="shelf">
      <div className="shelf-head">
        <h2>{title}</h2>
        <button className="shelf-more" data-more={moreTag} onClick={onMore}>
          {shuffle ? "换一批" : "查看全部"}
        </button>
      </div>
      <div className="shelf-row">
        {items.map((it) => (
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
        {Array.from({ length: Math.max(0, padTo - items.length) }, (_, i) => (
          <div className="card card-pad" key={"pad-" + i} aria-hidden="true">
            <div className="card-cover" />
            <div className="card-title">…</div>
            <div className="card-sub">…</div>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ── 加载骨架 ──────────────────────────────
 * 四块内容各自异步回来，谁没到就给谁摆一副同尺寸的空壳：
 * 卡片沿用 .card 那套（封面 aspect-ratio: 1），列表沿用 56px 行高，
 * 所以内容落地时是原地替换，页面高度不变。
 */
function HeroSkeleton() {
  return (
    <section className="hero is-skeleton" aria-hidden="true">
      <div className="hero-copy">
        <span className="sk sk-kicker" />
        <span className="sk sk-title" />
        <span className="sk sk-sub" />
        <span className="sk sk-btn" />
      </div>
      <div className="hero-wall sk" />
    </section>
  );
}

function CardSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="shelf-row" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div className="card is-skeleton" key={i}>
          <div className="card-cover sk" />
          <span className="sk sk-line" />
          <span className="sk sk-line short" />
        </div>
      ))}
    </div>
  );
}

function ShelfSkeleton({ title, count = 6 }: { title: string; count?: number }) {
  return (
    <section className="shelf is-skeleton" aria-hidden="true">
      <div className="shelf-head">
        <h2>{title}</h2>
      </div>
      <CardSkeleton count={count} />
    </section>
  );
}

function AlbumSkeleton() {
  return (
    <section className="shelf is-skeleton" aria-hidden="true">
      <div className="shelf-head">
        <h2>推荐专辑</h2>
      </div>
      <div className="alb-strip">
        {Array.from({ length: 6 }, (_, i) => (
          <div className="alb-tile is-skeleton" key={i}>
            <span className="sk sk-cover" />
            <span className="sk sk-line" />
            <span className="sk sk-line short" />
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * 首页三块（推荐歌单 / 推荐专辑 / 最近新歌）每次进来都要换一批。
 *
 * 不能用随机数：重启后很容易正好撞回上一次那一组，看着就像没换。
 * 记在本地，每次启动与每次从后台恢复都 +1，三块按这个数取起始页。
 */
const HOME_SEED_KEY = "aurora.home-seed";

function bumpHomeSeed(): number {
  try {
    const n = ((Number(localStorage.getItem(HOME_SEED_KEY)) || 0) + 1) % 100000;
    localStorage.setItem(HOME_SEED_KEY, String(n));
    return n;
  } catch {
    /* 写不进本地时退回分钟数：同一分钟内一致，跨分钟会变 */
    return Math.floor(Date.now() / 60000);
  }
}

/* 同一批歌换一面：从第 n 首开始读，墙正面、编号与播放顺序跟着换 */
function rotated<T>(list: T[], by: number): T[] {
  if (list.length === 0) return list;
  const k = by % list.length;
  return k === 0 ? list : [...list.slice(k), ...list.slice(0, k)];
}

export function HomePage() {
  /* 每次进首页、每次从后台回到前台都换一组内容 */
  const [seed, setSeed] = useState(bumpHomeSeed);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") setSeed(bumpHomeSeed());
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const setView = useView((s) => s.setView);
  const openDetail = useView((s) => s.openDetail);
  /* 点「播放」放的是整批：只把一首塞进队列，上一首/下一首就没得可切了 */
  const playQueue = usePlayer((s) => s.playQueue);
  const recentList = usePlayer((s) => s.recent);
  const enabledPlatforms = useSettings((s) => s.value.enabledProviders);

  const initCatalog = useCatalog((s) => s.init);
  const playlists = useCatalog((s) => s.playlists);
  const morePlaylists = useCatalog((s) => s.morePlaylists);
  /*
   * 推荐歌单的「换一批」是真换：池子按 18 张（六列三行）一页往后挪，挪到底再按页
   * 向平台要一屏。早先那版是把同一批卡片整体平移两位，十二张里十张重复，一眼就
   * 看得出没换。
   */
  const [plPage, setPlPage] = useState(0);
  const [plExtra, setPlExtra] = useState<Playlist[]>([]);
  const plPool = plExtra.length > 0 ? [...playlists, ...plExtra] : playlists;
  const plPages = Math.max(1, Math.floor(plPool.length / 18));
  /* 起始页由进页次数决定：这次进来先看第 seed 页，换一批再往后挪 */
  const plAt = (plPage + seed) % plPages;
  let plList = plPool.slice(plAt * 18, plAt * 18 + 18);
  /* 最后一页不满就回到首批：宁可重复一轮，也不留半行空位。 */
  if (plList.length < 18 && plPool.length >= 18) plList = plPool.slice(0, 18);

  const turnPlaylists = () => {
    const next = plPage + 1;
    /* 按「起点 + 已翻页数」算到底没有：起点是 seed，不能只看 plPage */
    if (plPage + seed + 1 >= plPages && plPool.length > 0) {
      void morePlaylists(Math.ceil(plPool.length / 18)).then((more) => {
        if (more.length > 0) setPlExtra((prev) => [...prev, ...more]);
      });
    }
    setPlPage(next);
  };

  /* 目录刷新（换平台配置）后池子换了，页码与追加的批次一起作废。 */
  useEffect(() => {
    setPlPage(0);
    setPlExtra([]);
  }, [playlists]);
  const myPlaylists = useCatalog((s) => s.myPlaylists);
  const newAlbums = useCatalog((s) => s.newAlbums);
  /* 目录首次读取什么时候算完：决定骨架要不要继续摆着 */
  const catalogReady = useCatalog((s) => s.ready);
  /* 新碟上架比首屏晚一轮回来，专辑骨架要等它：否则区块会先消失再长出来 */
  const detailReady = useCatalog((s) => s.detailReady);
  const collected = useCollectedAlbums();
  /* 新歌也留三页池子：一页 12 首，换一批往后挪一页 */
  const { songs: fresh, loading: freshLoading } = useDiscover("newsongs", 36);

  /* 专辑与最近新歌都按 12 一页翻，起始页同样由 seed 决定 */
  const [albPage, setAlbPage] = useState(0);
  const albPages = Math.max(1, Math.ceil(newAlbums.length / 12));
  const albAt = (albPage + seed) % albPages;
  let albList = newAlbums.slice(albAt * 12, albAt * 12 + 12);
  if (albList.length < 12 && newAlbums.length >= 12) albList = newAlbums.slice(0, 12);

  const [freshPage, setFreshPage] = useState(0);
  const freshPages = Math.max(1, Math.ceil(fresh.length / 12));
  const freshAt = (freshPage + seed) % freshPages;
  let freshList = fresh.slice(freshAt * 12, freshAt * 12 + 12);
  if (freshList.length < 12 && fresh.length >= 12) freshList = fresh.slice(0, 12);

  useEffect(() => {
    initCatalog();
  }, [initCatalog]);

  /* 今日推荐取当日第一张推荐歌单的曲目：匿名也能拿到，且封面是真图 */
  const [daily, setDaily] = useState<Track[]>([]);
  const [dailyName, setDailyName] = useState("");
  /* 每日推荐这一路不管成没成，第一次返回后就别再摆骨架了 */
  const [dailySettled, setDailySettled] = useState(false);
  /* 今日推荐也要换：从推荐歌单池里按进页次数挑一张当底，未登录时这一张就是整屏来源 */
  const topPlaylist = playlists.length > 0 ? playlists[seed % playlists.length] : undefined;
  useEffect(() => {
    const topId = topPlaylist ? topPlaylist.id.slice(topPlaylist.id.indexOf(":") + 1) : "";
    let alive = true;
    let timer = 0;

    /* 上游偶发 502 / 超时：重试两次再算了，不然首页会一直显示兜底的「最近上新」 */
    const load = async (attempt: number) => {
      const api = window.aurora?.provider;
      if (!api) {
        setDailySettled(true);
        return;
      }
      /* 登录后先要当日推荐；未登录时上游给空数组，退回第一张推荐歌单的曲目 */
      const recRes = await api.call<ProviderTrack[]>("netease", "dailyRecommend", []);
      if (!alive) return;
      if (recRes.ok && recRes.data.length > 0) {
        setDaily(recRes.data.map(trackFromProvider).slice(0, 30));
        setDailyName("每日推荐");
        setDailySettled(true);
        return;
      }
      if (!topId) {
        setDailySettled(true);
        return;
      }
      const res = await api.call<{ playlist: { name: string }; tracks: ProviderTrack[] }>(
        "netease",
        "playlist",
        [topId],
      );
      if (!alive) return;
      if (!res.ok) {
        if (attempt < 2) timer = window.setTimeout(() => void load(attempt + 1), 900);
        else setDailySettled(true);
        return;
      }
      const list = res.data.tracks.map(trackFromProvider).slice(0, 30);
      if (list.length === 0) {
        setDailySettled(true);
        return;
      }
      setDaily(list);
      setDailyName(res.data.playlist?.name ?? topPlaylist?.name ?? "");
      setDailySettled(true);
    };

    void load(0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [topPlaylist]);

  /* 封面墙 = 今日推荐那批，点中间那张就放它 */
  const isDaily = daily.length > 0;
  /* 封面墙固定摊一屏：新歌池子扩到 36 只是给「换一批」用的，墙不跟着变长。
   * 登录时每日推荐当天是固定的一批，按进页次数转一下，正面与编号每次不同。 */
  const wall = isDaily ? rotated(daily, seed) : fresh.slice(0, 12);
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

  /* 喜欢是平台账号里的红心：卡片数字与点进去那一页必须是同一份账 */
  const likedTracks = usePlatformLikes((s) => s.tracks);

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
      sub: likedTracks.length > 0 ? `${likedTracks.length} 首` : "登录后同步",
      icon: "heart",
      view: "liked",
      cover: likedTracks[0]?.cover,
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

      {daily.length > 0 ? (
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
                if (wall.length > 0) playQueue(wall, 0);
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
              if (wall.length > 0) playQueue(wall, i);
            }}
          />
        </section>
      ) : dailySettled ? null : (
        <HeroSkeleton />
      )}

      <section className="quick-row" data-count={quick.length}>
        {quick.map(({ key, title, sub, icon, view, cover }) => (
          <button className="quick" key={key} data-quick={key} onClick={() => setView(view)}>
            <span className={cover ? "quick-mark has-cover" : "quick-mark"}>
              {cover ? (
                <>
                  <img src={sizedCover(cover, 88) ?? cover} alt="" loading="lazy" />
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

      {plList.length > 0 ? (
        <Shelf
          title="推荐歌单"
          items={plList.map((p) => ({
            id: p.id,
            title: p.name,
            sub: p.count + " 首",
            sources: [p.source],
            cover: p.cover,
            onOpen: () => openDetail({ kind: "playlist", id: p.id, name: p.name }),
          }))}
          shuffle
          moreTag="playlists"
          onMore={turnPlaylists}
          padTo={18}
        />
      ) : catalogReady ? null : (
        <ShelfSkeleton title="推荐歌单" count={18} />
      )}

      {newAlbums.length > 0 ? (
        <AlbumStrip
          items={albList.map((a) => ({
            id: a.id,
            title: a.name,
            sub: a.artist,
            sources: a.sources ?? [a.source],
            cover: a.cover,
            onOpen: () => openDetail({ kind: "album", id: a.id, name: a.name }),
          }))}
          onMore={() => setAlbPage(albPage + 1)}
        />
      ) : detailReady ? null : (
        <AlbumSkeleton />
      )}

      {fresh.length > 0 ? (
        <section className="shelf">
          <div className="shelf-head">
            <h2 className="shelf-title">最近新歌</h2>
            <button
              className="shelf-more"
              data-more="newsongs"
              onClick={() => setFreshPage(freshPage + 1)}
            >
              换一批
            </button>
          </div>
          <TrackList
            tracks={freshList}
            onPlay={(t) => {
              const i = freshList.findIndex((x) => x.id === t.id);
              playQueue(freshList, i < 0 ? 0 : i);
            }}
            onOpen={openDetail}
          />
        </section>
      ) : freshLoading ? (
        <section className="shelf is-skeleton" aria-hidden="true">
          <div className="shelf-head">
            <h2 className="shelf-title">最近新歌</h2>
          </div>
          <TrackSkeleton rows={12} />
        </section>
      ) : null}

      {recentList.length > 0 ? (
        <Shelf
          title="最近听过"
          items={recentList.slice(0, 12).map((r) => ({
            id: r.id,
            title: r.title,
            sub: r.artist,
            cover: r.cover,
            onPlay: () => {
              const i = recentList.findIndex((x) => x.id === r.id);
              playQueue(recentList, i < 0 ? 0 : i);
            },
          }))}
          onMore={() => setView("recent")}
        />
      ) : null}
    </div>
  );
}
