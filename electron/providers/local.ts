import path from "node:path";
import { mediaUrlFor } from "../media/protocol";
import { readLibrary } from "../local/store";
import type { Provider, Track } from "./types";

/**
 * 本机曲目的身份就是绝对路径：库里路径唯一，省掉一层编解码。
 * 只有拼 aurora-media 的 URL 时才 base64url（pathname 放不下盘符与中文）。
 */
function toTrack(t: {
  path: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  cover?: string;
}): Track {
  return {
    id: "local:" + t.path,
    provider: "local",
    nativeId: t.path,
    title: t.title,
    artists: [t.artist],
    album: t.album,
    albumId: null,
    duration: t.duration,
    cover: t.cover ?? null,
    fee: 0,
    artistId: null,
  };
}

export const localProvider: Provider = {
  id: "local",
  label: "本机",
  accent: "#8b8b99",
  capabilities: ["search", "stream"],

  async search(query, limit = 30) {
    const q = query.trim().toLowerCase();
    const songs = !q
      ? []
      : readLibrary()
          .tracks.filter((t) => {
            return (
              t.title.toLowerCase().includes(q) ||
              t.artist.toLowerCase().includes(q) ||
              t.album.toLowerCase().includes(q)
            );
          })
          .slice(0, limit)
          .map(toTrack);
    return { songs, albums: [], artists: [] };
  },

  async stream(nativeId) {
    const file = path.normalize(nativeId);
    const known = readLibrary().tracks.some((t) => path.normalize(t.path) === file);
    if (!known) throw new Error("该文件已不在库中，请重新扫描本机目录");
    return { url: mediaUrlFor(file), bitrate: 0, level: "本地", trial: false, expiresAt: null };
  },
};
