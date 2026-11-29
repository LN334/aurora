import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supportsCapability } from './capability'
import { listAvailableProviders } from './registry'
import { songsMatchAlbum, songsMatchArtist } from './presence-match'
import { presenceKey } from './presence-key'
import type { ProviderId } from './types'

/**
 * 这张专辑 / 这位艺人**在哪些平台上有**。
 *
 * 收藏页上的色点此前回答的是「你在哪几家收藏了它」——于是只在网易云收藏过的
 * 专辑永远只挂一颗点，哪怕 QQ 与酷狗都有同一张。用户读到的是「平台覆盖」，
 * 界面给的却是「收藏归属」，这就是「没显示全」。
 *
 * 判据只能去问平台：按名字搜一轮，看回来的歌里有没有对得上的专辑名 / 艺人名。
 * 搜索很贵（每张卡每家一次），所以这里做三件事：只在卡片进入视口时问、单飞
 * 队列限速、答案记七天。
 */

type PresenceKind = 'album' | 'artist'

interface PresenceTarget {
  /** 卡片在列表里的键，回填时用它认卡。 */
  key: string
  /** 这张卡是从哪家来的——它自己那颗点不用搜。 */
  providerId: ProviderId
  name: string
  /** 专辑要带上歌手：同名不同歌手的《精选集》不是同一张。 */
  artistName?: string
}

/*
 * 七天。平台上的「有没有」很少变，而每次重新搜一遍是几十次请求；
 * 一周一次足够追上新增与下架。
 */
const TTL_MS = 7 * 24 * 60 * 60 * 1000
const STORE_KEY = 'aurora.presence.v1'
const STORE_LIMIT = 4_000

/** 每家的搜索都限流，串着发就够慢；两条并发能压掉一半等待。 */
const CONCURRENCY = 2
/** 两条并发之间再垫一点，别让收藏页一进来就顶到人家的限流线。 */
const GAP_MS = 140

interface Cached {
  at: number
  places: ProviderId[]
}

const memory = new Map<string, Cached>()
let diskLoaded = false

function loadDisk(): void {
  if (diskLoaded) return
  diskLoaded = true
  try {
    const raw = window.localStorage.getItem(STORE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as Record<string, Cached>
    for (const [key, value] of Object.entries(parsed)) {
      if (!value || !Array.isArray(value.places)) continue
      if (Date.now() - value.at > TTL_MS) continue
      memory.set(key, { at: value.at, places: value.places })
    }
  } catch {
    /* 读不出来就当没缓存，重新问一遍不影响正确性。 */
  }
}

function saveDisk(): void {
  try {
    const entries = [...memory.entries()].slice(-STORE_LIMIT)
    window.localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(entries)))
  } catch {
    /* 写不进去（配额满、隐私模式）也不该让页面失败。 */
  }
}


function cachedPlaces(kind: PresenceKind, target: PresenceTarget): ProviderId[] | null {
  const hit = memory.get(presenceKey(kind, target))
  if (!hit) return null
  if (Date.now() - hit.at > TTL_MS) {
    memory.delete(presenceKey(kind, target))
    return null
  }
  return hit.places
}

/* ---------------- 队列 ---------------- */

interface Job {
  kind: PresenceKind
  target: PresenceTarget
  done(places: ProviderId[]): void
}

const queue: Job[] = []
let running = 0

function pump(): void {
  while (running < CONCURRENCY && queue.length > 0) {
    const job = queue.shift()
    if (!job) return
    running += 1
    void resolvePlaces(job.kind, job.target)
      .then((places) => {
        memory.set(presenceKey(job.kind, job.target), { at: Date.now(), places })
        job.done(places)
      })
      .catch(() => job.done([]))
      .finally(() => {
        running -= 1
        saveDisk()
        window.setTimeout(pump, GAP_MS)
      })
  }
}

async function resolvePlaces(kind: PresenceKind, target: PresenceTarget): Promise<ProviderId[]> {
  const providers = listAvailableProviders()
  const others = providers.filter(
    (provider) =>
      provider.id !== target.providerId && supportsCapability(provider, 'search') && provider.search
  )
  if (others.length === 0) return []

  const query =
    kind === 'album' && target.artistName ? `${target.name} ${target.artistName}` : target.name

  const found = await Promise.all(
    others.map(async (provider) => {
      const search = provider.search
      if (!search) return null
      try {
        const result = await search.search(query, 'song', 40)
        const hit =
          kind === 'album'
            ? songsMatchAlbum(result.songs, target.name, target.artistName ?? '')
            : songsMatchArtist(result.songs, target.name)
        return hit ? provider.id : null
      } catch {
        /* 一家问不出来不算「没有」，下一次进视口再问。 */
        return null
      }
    })
  )

  /* 按平台列表顺序排（与侧栏、徽章同序），别让并发回来的顺序决定色点顺序。 */
  const order = new Map(providers.map((provider, index) => [provider.id, index]))
  return found
    .filter((id): id is ProviderId => Boolean(id))
    .sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99))
}

/** 把一个目标排进队列；已经在缓存里的直接给答案。 */
function request(
  kind: PresenceKind,
  target: PresenceTarget,
  done: (places: ProviderId[]) => void
): void {
  loadDisk()
  const hit = cachedPlaces(kind, target)
  if (hit) {
    done(hit)
    return
  }
  queue.push({ kind, target, done })
  pump()
}

/* ---------------- 页面用的 hook ---------------- */

interface PresenceBinding {
  /** 卡片容器（滚动的那层）的 ref。 */
  root: (node: HTMLElement | null) => void
  /** 已经问到的「还有哪些平台」；按卡片 key 取。 */
  marks: Record<string, ProviderId[]>
}

/**
 * 卡片进入视口时去问平台。
 *
 * 只问看得到的那些：收藏页常有几百张卡，一次性全问既慢又会撞限流；而留在
 * 屏幕外的卡本来也看不见色点。问过的答案记七天，下次进来直接出标记。
 */
export function usePresence(
  kind: PresenceKind,
  targets: readonly PresenceTarget[]
): PresenceBinding {
  const [marks, setMarks] = useState<Record<string, ProviderId[]>>({})
  const rootRef = useRef<HTMLElement | null>(null)

  const byKey = useMemo(() => {
    const map = new Map<string, PresenceTarget>()
    for (const target of targets) map.set(target.key, target)
    return map
  }, [targets])

  const root = useCallback((node: HTMLElement | null) => {
    rootRef.current = node
  }, [])

  useEffect(() => {
    /* 卡片容器没接上时退到整页：这一页本来就只有一块网格。 */
    const scope = rootRef.current ?? document.body

    loadDisk()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const key = (entry.target as HTMLElement).dataset.presence
          if (!key) continue
          const target = byKey.get(key)
          if (!target) continue
          observer.unobserve(entry.target)
          request(kind, target, (places) => {
            if (places.length === 0) return
            setMarks((all) => ({ ...all, [key]: places }))
          })
        }
      },
      { rootMargin: '240px' }
    )

    /* 先把缓存里的答案铺上，再盯没问过的卡。 */
    const nodes = scope.querySelectorAll<HTMLElement>('[data-presence]')
    for (const node of nodes) {
      const key = node.dataset.presence
      if (!key) continue
      const target = byKey.get(key)
      if (!target) continue
      const hit = cachedPlaces(kind, target)
      if (hit && hit.length > 0) {
        setMarks((all) => (all[key] ? all : { ...all, [key]: hit }))
        continue
      }
      if (hit) continue
      observer.observe(node)
    }

    return () => observer.disconnect()
  }, [kind, byKey])

  return { root, marks }
}
