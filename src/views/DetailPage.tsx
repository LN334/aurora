import { useCallback, useEffect, useMemo, useState } from "react";
import { useView, type DetailRef } from "../app/view";
import type { ProviderId, ProviderSearch, ProviderTrack } from "../bridge/env";
import { usePlayer } from "../features/player/store";
import { useLyrics } from "../features/player/lyrics";
import { trackFromProvider } from "../features/library/fromProvider";
import { fmtDuration, type Album, type Artist, type Playlist, type Track } from "../features/library/model";
import { ArtWall } from "../ui/ArtWall";
import { Cover } from "../ui/Cover";
import { Icon } from "../ui/Icon";
import { ProviderTags } from "../ui/ProviderLogo";
import { TrackList } from "../ui/TrackList";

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

/** 单曲详情：封面 + 基本信息 + 歌词，三个跳转都在。 */
function TrackDetail({ track, onOpen }: { track: Track; onOpen: (ref: DetailRef) => void }) {
  const playTrack = usePlayer((s) => s.playTrack);
  const { lines, loading } = useLyrics(track);
  const sources = track.sources ?? [track.source];

  return (
    <>
      <div className="detail-head">
        <Cover seed={track.title} src={track.cover} size={176} radius={12} badges={sources} />
        <div className="detail-meta">
          <span className="page-kicker">
            歌曲
            <ProviderTags ids={sources} />
          </span>
          <h1 className="detail-title">{track.title}</h1>
          <p className="detail-sub">
            <button
              className="detail-link"
              onClick={() =>
                onOpen({
                  kind: "artist",
                  id: track.artistId ? track.source + ":" + track.artistId : undefined,
                  name: track.artist.split(" / ")[0],
                })
              }
            >
              {track.artist}
            </button>
            {" · "}
            <button
              className="detail-link"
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
            {" · " + fmtDuration(track.duration)}
          </p>
          <div className="detail-acts">
            <button className="hero-play" onClick={() => playTrack(track)}>
              <Icon name="play" size={15} style={{ marginLeft: 2 }} />
              播放
            </button>
          </div>
        </div>
      </div>

      <div className="detail-lyrics">
        {loading ? (
          <p className="detail-hint">正在加载歌词</p>
        ) : lines.length === 0 ? (
          <p className="detail-hint">暂无歌词。</p>
        ) : (
          lines.slice(0, 40).map((l, i) => (
            <p className="dl-line" key={i}>
              {l.text || " "}
            </p>
          ))
        )}
      </div>
    </>
  );
}

/* 详情页的「播放全部」：把这页曲目整张塞进队列，而不是只播第一首。 */
function PlayAll({ list }: { list: Track[] }) {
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
      return (
        <div className="detail-head">
          <Cover
            seed={album.name}
            src={album.cover}
            size={176}
            radius={12}
            badges={album.sources ?? [album.source]}
          />
          <div className="detail-meta">
            <span className="page-kicker">
              专辑
              <ProviderTags ids={album.sources ?? [album.source]} />
            </span>
            <h1 className="detail-title">{album.name}</h1>
            <p className="detail-sub">
              <button className="detail-link" onClick={() => onOpen({ kind: "artist", name: album.artist })}>
                {album.artist}
              </button>
              {album.year ? " · " + album.year : ""} · {tracks.length} 首
            </p>
            <PlayAll list={tracks} />
          </div>
        </div>
      );
    }
    if (loaded.kind === "artist") {
      const { artist } = loaded;
      return (
        <div className="detail-head">
          <Cover
            seed={artist.name}
            src={artist.cover}
            size={176}
            radius={88}
            badges={artist.sources ?? [artist.source]}
          />
          <div className="detail-meta">
            <span className="page-kicker">
              艺人
              <ProviderTags ids={artist.sources ?? [artist.source]} />
            </span>
            <h1 className="detail-title">{artist.name}</h1>
            <p className="detail-sub">
              {tracks.length} 首歌曲 · {artist.albumCount ?? loaded.albums.length} 张专辑
            </p>
            {artist.briefDesc ? <p className="detail-brief">{artist.briefDesc}</p> : null}
            <PlayAll list={tracks.slice(0, 10)} />
          </div>
        </div>
      );
    }
    const { playlist } = loaded;
    return (
      <div className="detail-head">
        <Cover
          seed={playlist.name}
          src={playlist.cover}
          size={176}
          radius={12}
          badges={playlist.sources ?? [playlist.source]}
        />
        <div className="detail-meta">
          <span className="page-kicker">
            {playlist.owned ? "我的歌单" : "歌单"}
            <ProviderTags ids={playlist.sources ?? [playlist.source]} />
          </span>
          <h1 className="detail-title">{playlist.name}</h1>
          <p className="detail-sub">
            {playlist.creator ? playlist.creator + " · " : ""}
            {playlist.count || tracks.length} 首
          </p>
          <PlayAll list={tracks} />
        </div>
      </div>
    );
  })();

  return (
    <div className="page detail-page">
      <button className="back-link" onClick={closeDetail}>
        ‹ 返回
      </button>

      {pending ? <p className="detail-hint">加载中</p> : null}
      {error ? (
        <div className="detail-empty">
          <div className="detail-empty-title">{detail.name || "内容获取失败"}</div>
          <p className="detail-hint">{error}</p>
          <p className="detail-hint">平台上可能没有对应条目，请更换名称或稍后重试。</p>
        </div>
      ) : null}

      {head}

      {loaded?.kind === "track" ? <TrackDetail track={loaded.track} onOpen={onOpen} /> : null}

      {loaded && loaded.kind !== "artist" && loaded.kind !== "track" && tracks.length === 0 ? (
        <p className="detail-hint">曲目获取失败，请稍后重试。</p>
      ) : null}

      {loaded && loaded.kind !== "artist" && loaded.kind !== "track" && tracks.length > 0 ? (
        <TrackList tracks={tracks} onOpen={onOpen} />
      ) : null}

      {loaded && loaded.kind === "artist" ? (
        <>
          <h2 className="section-title">热门歌曲</h2>
          {tracks.length > 0 ? (
            <TrackList tracks={tracks.slice(0, 10)} onOpen={onOpen} />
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
