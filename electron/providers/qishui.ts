import { app } from "electron";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createQishuiApi, createQishuiDeviceId, isQishuiDeviceId } from "qishui-music-api";
import type { QishuiApi, QishuiSession } from "qishui-music-api";
import { logLine } from "../app-log";
import { loadSettings } from "../settings";
import { qualityForFrom } from "../quality";
import { cacheKey, cachedUrl, warmCache } from "../cache/warm";
import { albumsFromTracks, artistsFromTracks } from "./derive";
import { trackId, type Album, type Artist, type Lyrics, type Playlist, type Provider, type Stream, type Track } from "./types";

const log = (text: string) => logLine("qishui", text);

/* ── 会话：设备 id 与登录态都要跨次启动 ─────────────────── */

type Persisted = { deviceId: string; session: QishuiSession | null };

const file = () => join(app.getPath("userData"), "qishui.json");

function load(): Persisted {
  try {
    const raw = JSON.parse(readFileSync(file(), "utf8")) as Persisted;
    if (typeof raw.deviceId === "string") return raw;
  } catch {
    /* 第一次跑或文件坏了都当没有 */
  }
  return { deviceId: "", session: null };
}

let persisted = load();
if (!isQishuiDeviceId(persisted.deviceId)) {
  persisted = { deviceId: createQishuiDeviceId(), session: null };
}
let session = persisted.session;
let revision = 0;

function save(): void {
  try {
    writeFileSync(file(), JSON.stringify({ deviceId: persisted.deviceId, session }), "utf8");
  } catch (e) {
    log("save session failed: " + (e instanceof Error ? e.message : String(e)));
  }
}

const sessions = {
  deviceId: persisted.deviceId,
  get revision() {
    return revision;
  },
  get: () => session,
  set: (value: QishuiSession) => {
    session = value;
    revision += 1;
    save();
  },
  clear: () => {
    session = null;
    revision += 1;
    save();
  },
};

let client: QishuiApi | null = null;
function api(): QishuiApi {
  if (!client) {
    client = createQishuiApi({
      deviceId: sessions.deviceId,
      sessions,
      fetch: ((input: string, init?: RequestInit) => fetch(input, init)) as typeof fetch,
      log: (text: string) => log(text),
    });
  }
  return client;
}

/* ── 上游对象 → 统一形状 ─────────────────────────────── */

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" ? (v as Rec) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/**
 * 抖音图床的裸 uri 不能直接取（会 400），必须拼 ~tplv-xxx-resize:W:H.jpeg。
 * template_prefix 本身已含 tplv- 前缀，别再补一次。
 */
function coverOf(value: unknown, size = 480): string | null {
  const cu = rec(value);
  const uri = str(cu.uri);
  if (!uri) return null;
  const base = str(arr(cu.urls)[0]) || "https://p3-luna.douyinpic.com/img/";
  const tpl = str(cu.template_prefix) || "tplv-b829550vbb";
  return base + uri + "~" + tpl + "-resize:" + size + ":" + size + ".jpeg";
}

function toTrack(item: unknown): Track {
  const it = rec(item);
  const base = rec(it.base_info);
  const rel = rec(it.related_info);
  const artists = arr(rel.artist_links).map((a) => rec(a));
  const album = rec(rel.album_link);
  const display = rec(it.display_info);
  return {
    id: trackId("qishui", str(it.id)),
    provider: "qishui",
    nativeId: str(it.id),
    title: str(base.name) || str(base.sub_name) || "未知曲目",
    artists: artists.map((a) => str(a.name)).filter(Boolean),
    album: str(album.name),
    albumId: album.id ? str(album.id) : null,
    artistId: artists[0] && artists[0].id ? str(artists[0].id) : null,
    duration: Math.round(Number(base.duration_ms ?? 0) / 1000),
    cover: coverOf(display.cover_url),
    fee: 0,
  };
}

/** 汽水的歌词是逐字 krc：`[起始ms,时长ms]<偏移,时长,0>字`，转成标准 LRC。 */
function krcToLrc(content: string): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const out: string[] = [];
  for (const raw of content.split("\n")) {
    const m = /^\[(\d+),(\d+)\](.*)$/.exec(raw.trim());
    if (!m) continue;
    const ms = Number(m[1]);
    const text = m[3].replace(/<\d+,\d+,\d+>/g, "").trim();
    if (!text) continue;
    const mm = Math.floor(ms / 60000);
    const ss = Math.floor((ms % 60000) / 1000);
    const cs = Math.floor((ms % 1000) / 10);
    out.push("[" + pad(mm) + ":" + pad(ss) + "." + pad(cs) + "]" + text);
  }
  return out.join("\n");
}

function ok<T>(r: { ok: true; data: T } | { ok: false; error: { code: string; message: string } }): T {
  if (!r.ok) throw new Error(r.error.message || r.error.code);
  return r.data;
}

/* ── adapter ─────────────────────────────────────────── */

/** 汽水的档位名与别家不同（standard / high / lossless / hires），这里做一次翻译。 */
function qishuiQuality(): "standard" | "high" | "lossless" | "hires" {
  /* 汽水用自己的一套名字（高 = high，而不是 higher），档位表与其余几家不同。 */
  return qualityForFrom(loadSettings(), "qishui") as "standard" | "high" | "lossless" | "hires";
}

export const qishuiProvider: Provider = {
  id: "qishui",
  label: "汽水",
  accent: "#ff4d6d",
  capabilities: [
    "search",
    "stream",
    "lyrics",
    "artist",
    "playlist",
    "login",
    "discover",
    "myPlaylists",
    "likeList",
    "like",
  ],

  async search(
    query,
    limit = 30,
    type: "song" | "album" | "artist" = "song",
  ): Promise<{ songs: Track[]; albums: Album[]; artists: Artist[] }> {
    const data = ok(await api().request("search", { query, limit, offset: 0 }));
    const tracks = arr(rec(data).items).map(toTrack);
    /* 汽水只认关键词，专辑与歌手从这批歌里推 */
    if (type === "album") {
      return { songs: [], albums: albumsFromTracks(tracks, "qishui"), artists: [] };
    }
    if (type === "artist") {
      return { songs: [], albums: [], artists: artistsFromTracks(tracks, "qishui") };
    }
    return { songs: tracks, albums: [], artists: [] };
  },

  async stream(nativeId): Promise<Stream> {
    const key = cacheKey("qishui", nativeId);
    const hit = await cachedUrl(key);
    if (hit) return { url: hit, bitrate: 0, level: "缓存", trial: false, expiresAt: null };
    const r = await api().request("audio", { id: nativeId, quality: qishuiQuality() });
    if (!r.ok) {
      /*
       * not-playable 有两种来源：真的未登录，或上游 /media/mget/ 没下发播放信息。
       * 一律说「去登录」会把「登录了但上游没给」也报成登录问题，所以先看登录态。
       */
      if (r.error.code === "not-playable") {
        const status = await api().request("login_status", {});
        const signedIn = status.ok && Boolean(status.data);
        throw new Error(
          signedIn
            ? "汽水未返回该曲的播放信息，请稍后重试"
            : "汽水的播放地址需要登录后才给，去「账号」页扫码登录一次",
        );
      }
      throw new Error(r.error.message);
    }
    const data = rec(r.data);
    warmCache(key, str(data.url));
    return {
      url: str(data.url),
      bitrate: 128000,
      level: "standard",
      trial: Boolean(data.preview),
      expiresAt: typeof data.expiresAt === "number" ? data.expiresAt : null,
    };
  },

  async lyrics(nativeId): Promise<Lyrics> {
    const r = await api().request("lyrics", { id: nativeId });
    if (!r.ok) return { lrc: null, translation: null };
    const entity = rec(rec(r.data).lyric_entity);
    const content = str(entity.content);
    return { lrc: content ? krcToLrc(content) : null, translation: null };
  },

  async artist(nativeId): Promise<{ artist: Artist; tracks: Track[]; albums: Album[] }> {
    const [detailRes, songsRes] = await Promise.all([
      api().request("artist_detail", { id: nativeId }),
      api().request("artist_songs", { id: nativeId, limit: 50 }),
    ]);
    if (!detailRes.ok) throw new Error(detailRes.error.message);
    const base = rec(rec(detailRes.data).base_info);
    const songs = songsRes.ok ? arr(rec(songsRes.data).items).map(toTrack) : [];
    return {
      artist: {
        id: trackId("qishui", nativeId),
        provider: "qishui",
        nativeId,
        name: str(base.name),
        cover: coverOf(base.url_avatar),
        songCount: Number(base.count_tracks ?? songs.length),
        albumCount: Number(base.count_albums ?? 0),
        briefDesc: str(base.intro) || undefined,
      },
      tracks: songs,
      albums: [],
    };
  },

  async discover(kind, limit = 12): Promise<{ songs: Track[]; playlists: Playlist[] }> {
    /* feed 只出曲目（不给歌单）；preference=fresh 是探索流，免登录可用 */
    if (kind !== "newsongs") return { songs: [], playlists: [] };
    const res = await api().request("feed", { preference: "fresh", count: Math.min(limit * 2, 40) });
    if (!res.ok) return { songs: [], playlists: [] };
    const rows = arr(rec(res.data).items);
    return { songs: rows.map(toTrack), playlists: [] };
  },

  async playlist(nativeId): Promise<{ playlist: Playlist; tracks: Track[] }> {
    const [detailRes, tracksRes] = await Promise.all([
      api().request("playlist_detail", { id: nativeId }),
      api().request("playlist_tracks", { id: nativeId, limit: 100 }),
    ]);
    if (!detailRes.ok) throw new Error(detailRes.error.message);
    const d = rec(detailRes.data);
    const base = rec(d.base_info);
    const display = rec(d.display_info);
    const list = tracksRes.ok ? arr(rec(tracksRes.data).items ?? rec(tracksRes.data).tracks).map(toTrack) : [];
    return {
      playlist: {
        id: trackId("qishui", nativeId),
        provider: "qishui",
        nativeId,
        name: str(base.title) || str(base.name),
        creator: "",
        count: Number(base.track_count ?? list.length) || list.length,
        cover: coverOf(display.url_cover),
        owned: false,
      },
      tracks: list,
    };
  },

  async like(nativeId, liked): Promise<boolean> {
    const status = await api().request("login_status", {});
    if (!status.ok || !status.data) throw new Error("汽水需登录后收藏");
    const res = await api().request("like_song", { id: nativeId, liked });
    if (!res.ok) throw new Error(res.error.message || "汽水收藏未生效");
    return true;
  },

  /** 自己建的与收藏来的都在 /me/playlist/ 与 /me/collection/mixed/，isOwned 区分。 */
  async myPlaylists(): Promise<Playlist[]> {
    const res = await api().request("user_playlists", { limit: 60, offset: 0 });
    if (!res.ok) return [];
    const rows = arr(rec(res.data).items);
    const out: Playlist[] = [];
    for (const row of rows) {
      const item = rec(row);
      const base = rec(item.base_info);
      const display = rec(item.display_info);
      const id = str(base.id);
      if (!id) continue;
      out.push({
        id: trackId("qishui", id),
        provider: "qishui",
        nativeId: id,
        name: str(base.title) || str(base.name),
        creator: "",
        count: Number(base.track_count ?? 0) || 0,
        cover: coverOf(display.url_cover),
        owned: item.isOwned === true,
      });
    }
    return out;
  },

  /** 喜欢列表只给 id，曲目要逐首取；限 50 首、每批 5 个并发。 */
  async likeList(): Promise<Track[]> {
    const res = await api().request("liked_songs", {});
    if (!res.ok) return [];
    const ids = arr(rec(res.data).ids).map(str).filter(Boolean).slice(0, 50);
    const out: Track[] = [];
    for (let i = 0; i < ids.length; i += 5) {
      const rows = await Promise.all(ids.slice(i, i + 5).map((id) => api().request("song_detail", { id })));
      for (const row of rows) {
        if (row.ok && row.data) out.push(toTrack(rec(row.data)));
      }
    }
    return out;
  },
  async account() {
    const r = await api().request("login_status", {});
    const user = r.ok ? rec(r.data) : {};
    if (!r.ok || !r.data) {
      return { provider: "qishui" as const, loggedIn: false, nickname: null, avatar: null, vip: false, vipTier: 0, level: 0 };
    }
    return {
      provider: "qishui" as const,
      loggedIn: true,
      nickname: str(user.nickname) || null,
      avatar: coverOf(user.avatar, 160),
      vip: Boolean(user.isVip),
      vipTier: user.isVip ? 1 : 0,
      level: 0,
    };
  },

  async qrStart() {
    const keyRes = await api().request("login_qr_key", {});
    if (!keyRes.ok) throw new Error(keyRes.error.message);
    const key = str(rec(keyRes.data).key);
    const qr = await api().request("login_qr_create", { key });
    if (!qr.ok) throw new Error(qr.error.message);
    return { key, image: str(rec(qr.data).imageUrl), url: "" };
  },

  async qrPoll(key) {
    const r = await api().request("login_qr_check", { key });
    if (!r.ok) return { status: "failed" as const, message: r.error.message };
    const state = str(rec(r.data).state) || str(r.data);
    if (state === "confirmed") return { status: "confirmed" as const };
    if (state === "scanned") return { status: "scanned" as const };
    if (state === "expired") return { status: "expired" as const };
    if (state === "error" || state === "refused") return { status: "failed" as const, message: "登录被拒绝" };
    return { status: "waiting" as const };
  },

  async logout() {
    await api().request("logout", {});
    sessions.clear();
    return true;
  },
};
