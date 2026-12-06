import { useEffect, useState } from "react";
import type { ProviderAlbum } from "../../bridge/env";
import { albumFromProvider } from "./fromProvider";
import { mergeAlbums } from "./merge";
import type { Album } from "./model";

/**
 * 收藏的专辑：遍历所有声明了 myAlbums 的平台取一份，按「专辑名 + 首位艺人」合一。
 *
 * 关系只存在于账号里，所以未登录就是空数组（各家上游也是这么回的）。
 * 外壳要数字、收藏页要整份，两边共用同一次请求：60 秒内不重复问平台。
 */
const TTL = 60_000;

let cache: { at: number; data: Album[] } | null = null;
let inflight: Promise<Album[]> | null = null;

export function clearCollectedAlbums(): void {
  cache = null;
  inflight = null;
}

async function loadCollected(): Promise<Album[]> {
  const api = window.aurora?.provider;
  if (!api) return [];
  const caps = await api.caps();
  const ids = caps.filter((p) => p.capabilities.includes("myAlbums") && p.enabled).map((p) => p.id);
  if (ids.length === 0) return [];
  const groups = await Promise.all(
    ids.map(async (id) => {
      const res = await api.call<ProviderAlbum[]>(id, "myAlbums", [200]);
      return res.ok ? res.data.map(albumFromProvider) : [];
    }),
  );
  return mergeAlbums(groups.flat());
}

export function useCollectedAlbums(): Album[] {
  const [albums, setAlbums] = useState<Album[]>(() => cache?.data ?? []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      if (cache && Date.now() - cache.at < TTL) {
        setAlbums(cache.data);
        return;
      }
      if (!inflight) {
        inflight = loadCollected().finally(() => {
          inflight = null;
        });
      }
      try {
        const data = await inflight;
        cache = { at: Date.now(), data };
        if (alive) setAlbums(data);
      } catch {
        if (alive) setAlbums([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  return albums;
}
