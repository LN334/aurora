import { useCallback, useEffect, useMemo, useState } from "react";
import { useView, type DetailRef } from "../app/view";
import type { ProviderId, ProviderSearch, ProviderTrack } from "../bridge/env";
import { usePlayer } from "../features/player/store";
import { locateLine, useLyrics } from "../features/player/lyrics";
import { trackFromProvider } from "../features/library/fromProvider";
import { fmtDuration, type Album, type Artist, type Playlist, type Track } from "../features/library/model";
import { ArtWall } from "../ui/ArtWall";
import { Cover } from "../ui/Cover";
import { Icon } from "../ui/Icon";
import { DetailHeader } from "../ui/DetailHeader";

import { TrackList } from "../ui/TrackList";
import { TrackSkeleton } from "../ui/TrackSkeleton";

type AlbumData = { album: Album; tracks: ProviderTrack[] };
type ArtistData = { artist: Artist; tracks: ProviderTrack[]; albums: Album[] };
type PlaylistData = { playlist: Playlist; tracks: ProviderTrack[] };

type Loaded =
  | { kind: "album"; album: Album; tracks: Track[] }
  | { kind: "artist"; artist: Artist; albums: Album[]; tracks: Track[] }
  | { kind: "playlist"; playlist: Playlist; tracks: Track[] }
  | { kind: "track"; track: Track };

const api = () => window.aurora?.provider;

/**
 * 把「某个名字」解析成平台 id。
 *
 * 列表里点歌手名时，很多曲子（榜单、搜索页的合并结果）压根没有 artistId，
 * 这时不能把按钮做成灰的——那会变成「有的能点有的不能」。
 * 统一做法是：拿名字去搜一次，搜到就用，搜不到就交给空态页。
 */
/** 上游偶发 502，搜一次不通就再试一次，别让「点歌手名」时好时坏。 */
async function searchWithRetry(name: string, kind: "song" | "album" | "artist"): Promise<ProviderSearch | null> {
  const p = api();
  if (!p) return null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const r = await p.call<ProviderSearch>("netease", "search", [name, 10, kind]);
    if (r.ok) return r.data;
    if (attempt === 0) await new Promise((res) => setTimeout(res, 700));
  }
  return null;
}

async function resolveByName(name: string, kind: "album" | "artist"): Promise<string | null> {
  const data = await searchWithRetry(name, kind);
  if (!data) return null;
  const hit = kind === "artist" ? data.artists[0] : data.albums[0];
  return hit ? hit.provider + ":" + hit.nativeId : null;
}

/** 随机播放用副本，别动列表本身。 */
function shuffleCopy<T>(list: T[]): T[] {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** 专辑总时长：超过一小时写「几小时几分」，否则 mm:ss。 */
function fmtSpan(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  if (h > 0) return h + " 小时 " + m + " 分";
  return m + ":" + String(sec).padStart(2, "0");
}

/** id 都没有时返回 null，让页面去走「按名字搜」。 */
function splitId(id: string): { provider: ProviderId; nativeId: string } | null {
  const sep = id.indexOf(":");
  if (sep <= 0) return null;
  return { provider: id.slice(0, sep) as ProviderId, nativeId: id.slice(sep + 1) };
}

async function loadDetail(ref: DetailRef): Promise<Loaded> {
  const p = api();
  if (!p) throw new Error("数据通道未就绪");

  /* 单曲：列表点进来时整条记录就在手上，直接用 */
  if (ref.kind === "track") {
    if (ref.track) return { kind: "track", track: ref.track };
    const st = usePlayer.getState();
    const pools = [st.queue, st.likes, st.recent];
    const local = pools.flat().find((t) => t.id === ref.id);
    if (local) return { kind: "track", track: local };
    const name = ref.name?.trim();
    if (!name) throw new Error("暂无可用信息");
    const data = await searchWithRetry(name, "song");
    if (!data) throw new Error("搜索失败，请稍后重试");
    const songs = data.songs.map(trackFromProvider);
    const hit = (ref.id ? songs.find((s) => s.id === ref.id) : undefined) ?? songs[0];
    if (!hit) throw new Error("未找到该歌曲");
    return { kind: "track", track: hit };
  }

  let id = ref.id;
  if (!id) {
    const name = ref.name?.trim();
    if (!name) throw new Error("缺少名称");
    if (ref.kind === "playlist") throw new Error("歌单需从列表打开");
    id = (await resolveByName(name, ref.kind)) ?? undefined;
    if (!id) {
      throw new Error(
        ref.kind === "artist" ? `网易云未找到歌手「${name}」` : `网易云未找到专辑「${name}」`,
      );
    }
  }

  const parts = splitId(id);
  if (!parts) throw new Error("标识无效");
  const { provider, nativeId } = parts;

  if (ref.kind === "album") {
    const r = await p.call<AlbumData>(provider, "album", [nativeId]);
    if (!r.ok) throw new Error(r.message);
    return { kind: "album", album: r.data.album, tracks: r.data.tracks.map(trackFromProvider) };
  }
  if (ref.kind === "artist") {
    const r = await p.call<ArtistData>(provider, "artist", [nativeId]);
    if (!r.ok) throw new Error(r.message);
    return {
      kind: "artist",
      artist: r.data.artist,
      albums: r.data.albums,
      tracks: r.data.tracks.map(trackFromProvider),
    };
  }
  const r = await p.call<PlaylistData>(provider, "playlist", [nativeId]);
  if (!r.ok) throw new Error(r.message);
  return { kind: "playlist", playlist: r.data.playlist, tracks: r.data.tracks.map(trackFromProvider) };
}

/**
 * 单曲详情只带自己那条来源；列表合并也只合并同一批里出现的条目。
 * 进详情页应当看得见「这首歌在几个平台都有」，所以按标题 + 首位歌手去其余
 * 已启用平台各搜一次，命中同一条（标题与首位歌手归一后相同）就并进 sources。
 * 搜索失败静默：这是补充信息，不该把页面拖成错误态。
 */
async function completeTrackSources(track: Track): Promise<Track> {
  const p = api();
  const base = track.sources ?? [track.source];
  if (!p || !track.title) return track;
  const caps = await p.caps().catch(() => []);
  const others = caps.filter((c) => c.enabled && c.id !== "local" && !base.includes(c.id as never)).map((c) => c.id);
  if (others.length === 0) return track;
  const keyOf = (t: { title: string; artist: string }) =>
    t.title.trim().toLowerCase() + "|" + (t.artist.split(" / ")[0] ?? "").trim().toLowerCase();
  const key = keyOf(track);
  const query = (track.title + " " + (track.artist.split(" / ")[0] ?? "")).trim();
  const results = await Promise.all(
    others.map((id) => p.call<ProviderSearch>(id, "search", [query, 10, "song"]).catch(() => null)),
  );
  const sources = new Set(base);
  for (const r of results) {
    if (!r?.ok) continue;
    for (const hit of r.data.songs.map(trackFromProvider)) {
      if (keyOf(hit) === key) sources.add(hit.source);
    }
  }
  return sources.size === base.length ? track : { ...track, sources: [...sources] };
}

function normName(v: string): string {
  return v.trim().toLowerCase();
}

/** 已启用、且不在这条记录已知来源里的平台。 */
async function missingProviders(base: string[]): Promise<string[]> {
  const p = api();
  if (!p) return [];
  const caps = await p.caps().catch(() => []);
  return caps.filter((c) => c.enabled && c.id !== "local" && !base.includes(c.id as never)).map((c) => c.id);
}

/**
 * 专辑 / 艺人的来源也要补：列表合并只覆盖同批出现的条目，点进详情页应当
 * 看得见「这张专辑几家都有」。匹配规则保守——专辑按「名字 + 艺人」、
 * 艺人按「名字完全相等」，宁可少标，不错标。
 */
async function completeAlbum(album: Album): Promise<Album> {
  const base = album.sources ?? [album.source];
  const pending = await missingProviders(base);
  if (pending.length === 0) return album;
  const query = (album.name + " " + album.artist).trim();
  const results = await Promise.all(
    pending.map((id) => api()!.call<ProviderSearch>(id, "search", [query, 10, "album"]).catch(() => null)),
  );
  const sources = new Set(base);
  for (const r of results) {
    if (!r?.ok) continue;
    for (const hit of r.data.albums) {
      if (normName(hit.name) === normName(album.name) && normName(hit.artist) === normName(album.artist)) {
        sources.add(hit.provider);
      }
    }
  }
  return sources.size === base.length ? album : { ...album, sources: [...sources] };
}

async function completeArtist(artist: Artist): Promise<Artist> {
  const base = artist.sources ?? [artist.source];
  const pending = await missingProviders(base);
  if (pending.length === 0) return artist;
  const results = await Promise.all(
    pending.map((id) => api()!.call<ProviderSearch>(id, "search", [artist.name, 10, "artist"]).catch(() => null)),
  );
  const sources = new Set(base);
  for (const r of results) {
    if (!r?.ok) continue;
    for (const hit of r.data.artists) {
      if (normName(hit.name) === normName(artist.name)) sources.add(hit.provider);
    }
  }
  return sources.size === base.length ? artist : { ...artist, sources: [...sources] };
}

/** 单曲详情：老版四页共用的版式，下面接整宽歌词。 */
function TrackDetail({ track, onOpen }: { track: Track; onOpen: (ref: DetailRef) => void }) {
  const playTrack = usePlayer((st) => st.playTrack);
  const progress = usePlayer((st) => st.progress);
  const liked = usePlayer((st) => st.likes.some((t) => t.id === track.id));
  const like = usePlayer((st) => st.like);
  const { lines, loading } = useLyrics(track);
  const [sources, setSources] = useState<string[]>(track.sources ?? [track.source]);

  // 先把已知来源画出来，其余平台在后台补；补不到就维持原样。
  useEffect(() => {
    let alive = true;
    setSources(track.sources ?? [track.source]);
    void completeTrackSources(track).then((done) => {
      if (alive) setSources(done.sources ?? [done.source]);
    });
    return () => {
      alive = false;
    };
  }, [track]);

  const artistRefs = track.artistRefs?.length
    ? track.artistRefs
    : track.artist.split(" / ").map((name, i) => ({ id: i === 0 ? (track.artistId ?? null) : null, name }));
  const { index: at } = locateLine(lines, progress);

  return (
    <>
      <DetailHeader
        art={<Cover seed={track.title} src={track.cover} size={186} radius={12} />}
        en="TRACK"
        kicker="歌曲"
        title={track.title}
        meta={
          <>
            {artistRefs.map((ar, i) => (
              <span key={ar.name + i}>
                {i > 0 ? <span className="sep2">/</span> : null}
                <button
                  className="dp-link"
                  onClick={() =>
                    onOpen({
                      kind: "artist",
                      id: ar.id ? track.source + ":" + ar.id : undefined,
                      name: ar.name,
                    })
                  }
                >
                  {ar.name}
                </button>
              </span>
            ))}
            <span className="sep2">·</span>
            <button
              className="dp-link"
              onClick={() =>
                onOpen({
                  kind: "album",
                  id: track.albumId ? track.source + ":" + track.albumId : undefined,
                  name: track.album,
                })
              }
            >
              {track.album}
            </button>
            <span className="sep2">·</span>
            <span>{fmtDuration(track.duration)}</span>
          </>
        }
        stats={[{ value: sources.length, label: "平台", highlight: true }]}
        actions={
          <>
            <button className="play-all" onClick={() => playTrack(track)}>
              <Icon name="play" size={15} style={{ marginLeft: 2 }} />
              播放
            </button>
            <button
              className={"dp-btn" + (liked ? " is-on" : "")}
              data-act="like"
              onClick={() => like(track)}
            >
              <Icon name="heart" size={15} />
              {liked ? "已喜欢" : "喜欢"}
            </button>
          </>
        }
      />

      <div className="track-lyrics">
        {loading ? (
          <p className="track-hint">正在加载歌词</p>
        ) : lines.length === 0 ? (
          <p className="track-hint">暂无歌词。</p>
        ) : (
          lines.slice(0, 100).map((l, i) => (
            <p className={"tl-line" + (i === at ? " is-on" : "")} key={i}>
              {l.text || " "}
              {l.trans ? <span className="tl-trans">{l.trans}</span> : null}
            </p>
          ))
        )}
      </div>
    </>
  );
}

function PlayAll({ list, withShuffle = false }: { list: Track[]; withShuffle?: boolean }) {
  if (list.length === 0) return null;
  return (
    <div className="detail-acts">
      <button
        className="play-all"
        data-act="play-all"
        onClick={() => usePlayer.getState().playQueue(list, 0)}
      >
        <Icon name="play" size={13} style={{ marginLeft: 2 }} />
        播放全部
      </button>
      {withShuffle && list.length > 1 ? (
        <button
          className="dp-btn"
          data-act="shuffle-all"
          onClick={() => usePlayer.getState().playQueue(shuffleCopy(list), 0)}
        >
          <Icon name="shuffle" size={14} />
          随机
        </button>
      ) : null}
    </div>
  );
}

export function DetailPage({ detail }: { detail: DetailRef }) {
  const closeDetail = useView((s) => s.closeDetail);
  const openDetail = useView((s) => s.openDetail);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(true);

  useEffect(() => {
    let alive = true;
    setPending(true);
    setError("");
    setLoaded(null);
    loadDetail(detail)
      .then((d) => {
        if (alive) setLoaded(d);
        if (d.kind === "album") {
          void completeAlbum(d.album).then((album) => {
            if (alive) setLoaded((current) => (current?.kind === "album" ? { ...current, album } : current));
          });
        }
        if (d.kind === "artist") {
          void completeArtist(d.artist).then((artist) => {
            if (alive) setLoaded((current) => (current?.kind === "artist" ? { ...current, artist } : current));
          });
        }
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : "获取失败");
      })
      .finally(() => {
        if (alive) setPending(false);
      });
    return () => {
      alive = false;
    };
  }, [detail]);

  const onOpen = useCallback((ref: DetailRef) => openDetail(ref), [openDetail]);

  const tracks = useMemo(() => (loaded && loaded.kind !== "track" ? loaded.tracks : []), [loaded]);

  const head = (() => {
    if (!loaded || loaded.kind === "track") return null;
    if (loaded.kind === "album") {
      const { album } = loaded;
      const total = tracks.reduce((sum, t) => sum + (t.duration || 0), 0);
      return (
        <DetailHeader
          art={<Cover seed={album.name} src={album.cover} size={186} radius={12} />}
          en="ALBUM"
          kicker="专辑"
          title={album.name}
          meta={
            <>
              <button className="dp-link" onClick={() => onOpen({ kind: "artist", name: album.artist })}>
                {album.artist}
              </button>
              {album.year ? (
                <>
                  <span className="sep2">·</span>
                  <span>{album.year}</span>
                </>
              ) : null}
            </>
          }
          stats={[
            { value: tracks.length, label: "曲目" },
            { value: total > 0 ? fmtSpan(total) : "—", label: "时长" },
            { value: album.sources?.length ?? 1, label: "平台", highlight: true },
          ]}
          actions={<PlayAll list={tracks} withShuffle />}
        />
      );
    }
    if (loaded.kind === "artist") {
      const { artist } = loaded;
      return (
        <DetailHeader
          round
          art={<Cover seed={artist.name} src={artist.cover} size={186} radius={93} />}
          en="ARTIST"
          kicker="艺人"
          title={artist.name}
          stats={[
            { value: tracks.length, label: "首歌曲" },
            { value: artist.albumCount ?? loaded.albums.length, label: "张专辑" },
            { value: artist.sources?.length ?? 1, label: "平台", highlight: true },
          ]}
          actions={<PlayAll list={tracks.slice(0, 10)} />}
          brief={artist.briefDesc || undefined}
        />
      );
    }
    const { playlist } = loaded;
    return (
      <DetailHeader
        art={<Cover seed={playlist.name} src={playlist.cover} size={186} radius={12} />}
        en="PLAYLIST"
        kicker={playlist.owned ? "我的歌单" : "歌单"}
        title={playlist.name}
        meta={playlist.creator ? <span>{playlist.creator}</span> : undefined}
        stats={[{ value: playlist.count || tracks.length, label: "曲目" }]}
        actions={<PlayAll list={tracks} withShuffle />}
      />
    );
  })();

  return (
    <div className="page detail-page">
      <button className="back-link" onClick={closeDetail}>
        ‹ 返回
      </button>

      {/* 曲目大多几十上百条，等的时候先按行高占上几行，回来时版面不跳。 */}
      {pending ? <TrackSkeleton rows={8} /> : null}
      {error ? (
        <div className="detail-empty">
          <div className="detail-empty-title">{detail.name || "内容获取失败"}</div>
          <p className="detail-hint">{error}</p>
          <p className="detail-hint">未找到对应条目。</p>
        </div>
      ) : null}

      {head}

      {loaded?.kind === "track" ? <TrackDetail track={loaded.track} onOpen={onOpen} /> : null}

      {loaded && loaded.kind !== "artist" && loaded.kind !== "track" && tracks.length === 0 ? (
        <p className="detail-hint">曲目获取失败，请稍后重试。</p>
      ) : null}

      {loaded && loaded.kind !== "artist" && loaded.kind !== "track" && tracks.length > 0 ? (
        <TrackList tracks={tracks} onOpen={onOpen} hideSource={loaded.kind === "album"} />
      ) : null}

      {loaded && loaded.kind === "artist" ? (
        <>
          <h2 className="section-title">热门歌曲</h2>
          {tracks.length > 0 ? (
            <TrackList tracks={tracks.slice(0, 10)} onOpen={onOpen} hideSource />
          ) : (
            <p className="detail-hint">该歌手暂无可用曲目。</p>
          )}
          {loaded.albums.length > 0 ? (
            <>
              <h2 className="section-title">专辑</h2>
              <ArtWall
                bare
                items={loaded.albums.map((a) => ({
                  id: a.id,
                  name: a.name,
                  sub: a.year ? String(a.year) : "专辑",
                  cover: a.cover,
                  onOpen: () => onOpen({ kind: "album", id: a.id, name: a.name }),
                }))}
              />
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
