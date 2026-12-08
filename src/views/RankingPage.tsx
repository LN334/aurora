import { useEffect, useRef, useState } from "react";
import { ProviderLogos } from "../ui/ProviderLogo";
import { TrackList } from "../ui/TrackList";
import { GENRES } from "../features/ranking/genres";
import { mergeRanking, type MergeList, type RankedTrack } from "../features/ranking/merge";
import { usePlayer } from "../features/player/store";
import { useSettings } from "../features/settings/store";
import type { ProviderId, ProviderInfo, ProviderTrack } from "../bridge/env";

type Toplist = {
  id: string;
  provider: ProviderId;
  nativeId: string;
  name: string;
  cover: string | null;
  updateFrequency: string;
};

type Board = { id: string; name: string; provider: ProviderId; count: number; freq: string };

/** Aurora 综合榜是虚拟平台：它没有自己的榜单，只有合出来的排序。 */
type Plat = ProviderId | "aurora";
const AURORA: Plat = "aurora";
/* 综合榜固定一百首：并集排序后截断，不因为「只有一家收录」就变短。 */
const AURORA_SIZE = 100;

type AuroraPick = { provider: ProviderId; nativeId: string };
type AuroraCat = { key: string; name: string; picks: AuroraPick[] };
type AuroraResult = { tracks: RankedTrack[]; marks: Record<string, string> };

/**
 * 每一类风格都是一个综合榜：从各家同风格的榜里各取最好那一个，按名次积分合并。
 * 少于两家的风格不出现——只有一家时那本来就是人家的榜，不该冒充「综合」。
 */
const AURORA_CATS = GENRES.filter((g) => g.key !== "other").map((g) => ({
  key: g.key,
  name: g.key === "acg" ? "综合 ACG 榜" : "综合" + g.label + "榜",
  re: g.re,
}));

/**
 * 平台真实榜单 + Aurora 综合榜。
 *
 * 单平台那栏只是把各家的 toplists / toplistTracks 摆出来，来源与更新时间照平台原话；
 * 综合榜是另一回事：它明确标注为算法合成，一行并列各家原始名次。
 */
export function RankingPage() {
  const playTrack = usePlayer((s) => s.playTrack);
  const order = useSettings((s) => s.value.providerOrder);

  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [active, setActive] = useState<Plat | null>(null);
  const [boards, setBoards] = useState<Board[]>([]);
  const [boardId, setBoardId] = useState("");
  const [tracks, setTracks] = useState<RankedTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openAll, setOpenAll] = useState(false);
  const [reload, setReload] = useState(0);

  const [cats, setCats] = useState<AuroraCat[]>([]);
  const [auroraPick, setAuroraPick] = useState("");
  const [auroraAt, setAuroraAt] = useState<AuroraResult | null>(null);

  useEffect(() => {
    (async () => {
      const api = window.aurora?.provider;
      if (!api) {
        setLoading(false);
        return;
      }
      const infos = await api.caps();
      const withTop = infos.filter((i) => i.capabilities.includes("toplists") && i.enabled);
      setProviders(withTop);
      /* 两家以上才有得合，否则直接进第一家平台 */
      if (withTop.length >= 2) setActive(AURORA);
      else if (withTop.length > 0) setActive(withTop[0].id as ProviderId);
      else setLoading(false);
    })();
  }, []);

  /* 综合榜第一步：先把各家榜单名目对一遍，决定哪些风格能凑够两家。 */
  useEffect(() => {
    if (active !== AURORA) return;
    /* 平台清单还没回来时先什么都不做，免得空跑一次报「对不上」。 */
    if (providers.length === 0) return;
    let alive = true;
    setLoading(true);
    setError("");
    setAuroraPick("");
    setAuroraAt(null);
    (async () => {
      const api = window.aurora?.provider;
      if (!api) {
        setLoading(false);
        return;
      }
      const all = await Promise.all(
        providers.map(async (p) => {
          const res = await api.call<Toplist[]>(p.id as ProviderId, "toplists");
          return { provider: p.id as ProviderId, boards: res.ok ? res.data : [] };
        }),
      );
      if (!alive) return;

      const plan: AuroraCat[] = [];
      for (const cat of AURORA_CATS) {
        const picks: AuroraPick[] = [];
        for (const list of all) {
          const hit = list.boards.find((b) => cat.re.test(b.name));
          if (hit) picks.push({ provider: list.provider, nativeId: hit.nativeId });
        }
        if (picks.length >= 2) plan.push({ key: cat.key, name: cat.name, picks });
      }
      if (plan.length === 0) {
        setCats([]);
        setError("各平台榜单无法对应，综合榜暂不可用");
        setLoading(false);
        return;
      }
      setCats(plan);
      setAuroraPick(plan[0].key);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [active, providers, reload]);

  /* 综合榜第二步：只拉当前选中那一类的榜。十几个风格全拉会变成几十个请求。 */
  useEffect(() => {
    if (active !== AURORA) return;
    const cat = cats.find((c) => c.key === auroraPick);
    if (!cat) return;
    let alive = true;
    setLoading(true);
    (async () => {
      const api = window.aurora?.provider;
      if (!api) {
        setLoading(false);
        return;
      }
      const fetched = await Promise.all(
        cat.picks.map(async (pick) => {
          const res = await api.call<ProviderTrack[]>(pick.provider, "toplistTracks", [pick.nativeId, 120]);
          return { provider: pick.provider, rows: res.ok ? res.data : [] };
        }),
      );
      const lists: MergeList[] = fetched.map((f) => ({
        provider: f.provider,
        tracks: f.rows.map((t) => ({
          nativeId: t.nativeId,
          title: t.title,
          artist: t.artists.join(" / "),
          album: t.album,
          duration: t.duration,
          cover: t.cover,
        })),
      }));
      const merged = mergeRanking(lists, { depth: 120, minPlatforms: 1, order }).slice(0, AURORA_SIZE);
      const marks: Record<string, string> = {};
      merged.forEach((t) => {
        if (t.marks) marks[t.id] = t.marks;
      });
      if (!alive) return;
      setAuroraAt({ tracks: merged, marks });
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [active, cats, auroraPick, order]);

  /* 单平台模式：榜单清单 */
  useEffect(() => {
    if (!active || active === AURORA) return;
    let alive = true;
    setLoading(true);
    setError("");
    (async () => {
      const api = window.aurora?.provider;
      if (!api) {
        setLoading(false);
        return;
      }
      const res = await api.call<Toplist[]>(active, "toplists");
      if (!alive) return;
      if (!res.ok) {
        setError(res.message);
        setBoards([]);
        setBoardId("");
        setLoading(false);
        return;
      }
      const next = res.data.map<Board>((b) => ({
        id: b.id,
        name: b.name,
        provider: b.provider,
        count: 0,
        freq: b.updateFrequency,
      }));
      setBoards(next);
      setBoardId((prev) => (prev && next.some((b) => b.id === prev) ? prev : (next[0]?.id ?? "")));
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [active, reload]);

  /* 单平台模式：榜单曲目 */
  useEffect(() => {
    if (!active || active === AURORA || !boardId) {
      if (active === null) setTracks([]);
      return;
    }
    const nativeId = boardId.slice(boardId.indexOf(":") + 1);
    let alive = true;
    setLoading(true);
    setError("");
    (async () => {
      const api = window.aurora?.provider;
      if (!api) {
        setLoading(false);
        return;
      }
      const res = await api.call<ProviderTrack[]>(active, "toplistTracks", [nativeId]);
      if (!alive) return;
      if (!res.ok) {
        setError(res.message);
        setTracks([]);
        setLoading(false);
        return;
      }
      const rows = res.data.map<RankedTrack>((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artists.join(" / "),
        album: t.album,
        duration: t.duration,
        source: t.provider,
        cover: t.cover,
      }));
      setTracks(rows);
      setBoards((prev) => prev.map((b) => (b.id === boardId ? { ...b, count: rows.length } : b)));
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [active, boardId, reload]);

  const current = providers.find((p) => p.id === active);
  const isAurora = active === AURORA;

  /* 榜单条比屏宽时：滚轮推横向，按住左键也能拖。滚到头就还给页面。 */
  const boardsRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = boardsRef.current;
    if (!el) return;
    const bar = (el.closest(".rank-bar") as HTMLElement | null) ?? el;
    const onWheel = (event: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 1) return;
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      event.preventDefault();
      const max = el.scrollWidth - el.clientWidth;
      el.scrollLeft = Math.max(0, Math.min(max, el.scrollLeft + event.deltaY));
    };
    bar.addEventListener("wheel", onWheel, { passive: false });

    let dragging = false;
    let moved = false;
    let startX = 0;
    let startLeft = 0;
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      if (el.scrollWidth <= el.clientWidth + 1) return;
      dragging = true;
      moved = false;
      startX = event.clientX;
      startLeft = el.scrollLeft;
    };
    const onMove = (event: PointerEvent) => {
      if (!dragging) return;
      const dx = event.clientX - startX;
      if (!moved && Math.abs(dx) < 5) return;
      if (!moved) {
        moved = true;
        el.classList.add("dragging");
        try {
          el.setPointerCapture(event.pointerId);
        } catch {
          /* 合成事件没有真实 pointerId，忽略即可。 */
        }
      }
      const max = el.scrollWidth - el.clientWidth;
      el.scrollLeft = Math.max(0, Math.min(max, startLeft - dx));
      event.preventDefault();
    };
    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      el.classList.remove("dragging");
      if (!moved) return;
      /* 拖完别让这次松手当成点了某个胶囊。 */
      const swallow = (event: Event) => {
        event.stopPropagation();
        event.preventDefault();
      };
      el.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => el.removeEventListener("click", swallow, { capture: true }), 0);
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    return () => {
      bar.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
    };
  }, [isAurora, cats.length, boards.length]);
  const shown = isAurora ? (auroraAt?.tracks ?? []) : tracks;

  /* 单平台榜单一共几十个，全摊出来是一堵墙。首屏只留官方那几个，其余收进「全部榜单」。 */
  const PIN = /飙升|新歌|热歌|原创/;
  const pinned = boards.filter((b) => PIN.test(b.name)).slice(0, 4);
  const quick = pinned.length > 0 ? pinned : boards.slice(0, 4);
  const picked = boards.find((b) => b.id === boardId);
  const quickShown = picked && !quick.some((b) => b.id === picked.id) ? [...quick.slice(0, 3), picked] : quick;
  const rest = boards.filter((b) => !quickShown.some((q) => q.id === b.id));

  const pick = (id: string) => {
    setBoardId(id);
    setOpenAll(false);
  };

  return (
    <div className="page">
      <div className="rank-tabs">
        {providers.length >= 2 ? (
          <button
            data-id="aurora"
            className={"rank-plat rank-plat-aurora" + (isAurora ? " on" : "")}
            onClick={() => setActive(AURORA)}
          >
            <i className="src-dot" style={{ background: "#8b7cff" }} />
            <span>Aurora</span>
            <span className="rank-badge">算法合并</span>
          </button>
        ) : null}
        {providers.map((p) => (
          <button
            key={p.id}
            data-id={p.id}
            className={"rank-plat" + (p.id === active ? " on" : "")}
            onClick={() => setActive(p.id as ProviderId)}
          >
            <ProviderLogos ids={[p.id]} size={13} />
            <span>{p.label}</span>
          </button>
        ))}
      </div>

      {isAurora ? (
        <div className="rank-bar">
          <div className="chips rank-boards" ref={boardsRef}>
            {cats.map((c) => (
              <button
                key={c.key}
                data-board={"aurora-" + c.key}
                className={"chip" + (c.key === auroraPick ? " on" : "")}
                onClick={() => setAuroraPick(c.key)}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="rank-bar">
          <div className="chips rank-boards" ref={boardsRef}>
            {quickShown.map((b) => (
              <button
                key={b.id}
                data-board={b.id}
                className={"chip" + (b.id === boardId ? " on" : "")}
                onClick={() => pick(b.id)}
              >
                {b.name}
              </button>
            ))}
          </div>
          {boards.length > quickShown.length ? (
            <button
              className={"rank-all-btn" + (openAll ? " on" : "")}
              onClick={() => setOpenAll((v) => !v)}
            >
              全部榜单
              <span>{boards.length}</span>
            </button>
          ) : null}
        </div>
      )}

      {isAurora ? null : openAll ? (
        <div className="rank-all">
          {rest.map((b) => (
            <button
              key={b.id}
              data-board={b.id}
              className={"rank-card" + (b.id === boardId ? " on" : "")}
              onClick={() => pick(b.id)}
            >
              <span className="rank-card-name">{b.name}</span>
              <span className="rank-card-freq">{b.freq || "—"}</span>
            </button>
          ))}
        </div>
      ) : null}

      {error ? (
        <div className="rank-error">
          <p className="rank-note">
            {current ? current.label + " · " : ""}
            {error}
          </p>
          <button className="rank-retry" onClick={() => setReload((n) => n + 1)}>
            重试
          </button>
        </div>
      ) : null}

      {loading && shown.length === 0 ? (
        <p className="rank-note">正在取榜…</p>
      ) : (
        <TrackList
          tracks={shown}
          onPlay={playTrack}
          marksOf={isAurora ? (t) => (auroraAt?.marks[t.id] ?? null) : undefined}
        />
      )}
    </div>
  );
}
