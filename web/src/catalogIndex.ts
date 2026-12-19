import type { Album, RecordingIndex, Theme } from './library'
import { rarities, type Pack } from './game'
import { packs } from './themes'

export type TierIndexBuckets<T extends RecordingIndex = RecordingIndex> = {
  byTier: T[][]
  unrated: T[]
  total: number
}

export type PackBucketSplit<T extends RecordingIndex = RecordingIndex> = {
  scoped: TierIndexBuckets<T>
  other: TierIndexBuckets<T>
}

export type CatalogMeta<T extends RecordingIndex = RecordingIndex> = {
  byId: Map<string, T>
  tierOf: Uint8Array
  themeTotals: Record<Theme, number>
  songCount: number
  allByTier: TierIndexBuckets<T>
  themeBuckets: (theme: Theme) => TierIndexBuckets<T>
  packBuckets: (pack: Pack, albums: readonly Album[]) => PackBucketSplit<T>
}

const tierLookup = new Map<string, number>(rarities.map((r, i) => [r, i]))
const cache = new WeakMap<readonly RecordingIndex[], CatalogMeta>()

export function matchesPackEntry(
  entry: RecordingIndex,
  pack: Pack,
  albumTargets: ReadonlySet<string>,
): boolean {
  switch (pack) {
    case 'mandarin':
    case 'global':
    case 'asia':
    case 'scores':
      return entry.themes.includes(pack)
    case 'jpop':
      return entry.region === '日本'
    case 'rock':
      return entry.genre === '摇滚' || entry.genre === '独立音乐'
    case 'groove':
      return entry.genre === '电子' || entry.genre === '节奏布鲁斯' || entry.genre === '嘻哈'
    case 'acoustic':
      return entry.genre === '民谣' || entry.genre === '爵士'
    case 'retro':
      return entry.year < 2000
    case 'fresh':
      return entry.year >= 2020
    case 'album':
      return albumTargets.has(entry.recordingId)
    default:
      return true
  }
}

function emptyBuckets<T extends RecordingIndex>(): TierIndexBuckets<T> {
  return {
    byTier: Array.from({ length: rarities.length }, () => []),
    unrated: [],
    total: 0,
  }
}

function pushTiered<T extends RecordingIndex>(buckets: TierIndexBuckets<T>, item: T, tierIdx: number) {
  if (tierIdx < rarities.length) buckets.byTier[tierIdx].push(item)
  else buckets.unrated.push(item)
  buckets.total++
}

export function getCatalogMeta<T extends RecordingIndex>(catalog: readonly T[]): CatalogMeta<T> {
  const existing = cache.get(catalog)
  if (existing) return existing as CatalogMeta<T>

  const len = catalog.length
  const byId = new Map<string, T>()
  const tierOf = new Uint8Array(len)
  const themeTotals: Record<Theme, number> = {
    all: len,
    mandarin: 0,
    global: 0,
    asia: 0,
    scores: 0,
  }
  const songs = new Set<string>()
  const allByTier = emptyBuckets<T>()

  for (let i = 0; i < len; i++) {
    const item = catalog[i]
    byId.set(item.recordingId, item)
    songs.add(item.songId)
    const tIdx = item.tier ? (tierLookup.get(item.tier) ?? 255) : 255
    tierOf[i] = tIdx
    pushTiered(allByTier, item, tIdx)
    const itemThemes = item.themes
    for (let j = 0; j < itemThemes.length; j++) {
      themeTotals[itemThemes[j]]++
    }
  }

  const themeCache = new Map<Theme, TierIndexBuckets<T>>()
  themeCache.set('all', allByTier)

  const packCache = new Map<string, PackBucketSplit<T>>()
  const albumKeyCache = new WeakMap<readonly Album[], { key: string; targets: Set<string> }>()

  function getAlbumInfo(albums: readonly Album[]) {
    let info = albumKeyCache.get(albums)
    if (!info) {
      const targets = new Set<string>()
      for (let i = 0; i < albums.length; i++) {
        const ids = albums[i].recordingIds
        for (let j = 0; j < ids.length; j++) targets.add(ids[j])
      }
      info = { key: `${albums.length}:${targets.size}`, targets }
      albumKeyCache.set(albums, info)
    }
    return info
  }

  function themeBuckets(theme: Theme): TierIndexBuckets<T> {
    const hit = themeCache.get(theme)
    if (hit) return hit
    const buckets = emptyBuckets<T>()
    for (let i = 0; i < len; i++) {
      const item = catalog[i]
      if (item.themes.includes(theme as Exclude<Theme, 'all'>)) {
        pushTiered(buckets, item, tierOf[i])
      }
    }
    themeCache.set(theme, buckets)
    return buckets
  }

  const empty = emptyBuckets<T>()

  function packBuckets(pack: Pack, albums: readonly Album[]): PackBucketSplit<T> {
    if (
      pack === 'basic' ||
      pack === 'mix' ||
      pack === 'rare' ||
      pack === 'studio' ||
      pack === 'mega' ||
      pack === 'gold' ||
      pack === 'theme'
    ) {
      return { scoped: allByTier, other: empty }
    }
    const albumInfo = pack === 'album' ? getAlbumInfo(albums) : null
    const key = albumInfo ? `${pack}:${albumInfo.key}` : pack
    const hit = packCache.get(key)
    if (hit) return hit

    const scoped = emptyBuckets<T>()
    const other = emptyBuckets<T>()
    const targets = albumInfo ? albumInfo.targets : (emptySet as ReadonlySet<string>)
    for (let i = 0; i < len; i++) {
      const item = catalog[i]
      const tIdx = tierOf[i]
      if (matchesPackEntry(item, pack, targets)) pushTiered(scoped, item, tIdx)
      else pushTiered(other, item, tIdx)
    }
    const split = { scoped, other }
    packCache.set(key, split)
    return split
  }

  const meta: CatalogMeta<T> = {
    byId,
    tierOf,
    themeTotals,
    songCount: songs.size,
    allByTier,
    themeBuckets,
    packBuckets,
  }
  cache.set(catalog, meta as CatalogMeta)
  return meta
}

const emptySet = new Set<string>()

export function fastThemeProgress(
  catalog: readonly RecordingIndex[],
  owned: readonly { recordingId: string }[] | null,
) {
  const meta = getCatalogMeta(catalog)
  const counts: Record<Theme, number> = {
    all: 0,
    mandarin: 0,
    global: 0,
    asia: 0,
    scores: 0,
  }
  if (owned?.length) {
    const visited = new Set<string>()
    for (let i = 0; i < owned.length; i++) {
      const id = owned[i].recordingId
      if (visited.has(id)) continue
      const record = meta.byId.get(id)
      if (!record) continue
      visited.add(id)
      counts.all++
      const itemThemes = record.themes
      for (let j = 0; j < itemThemes.length; j++) {
        counts[itemThemes[j]]++
      }
    }
  }
  return packs.map(({ id }) => ({ count: counts[id], total: meta.themeTotals[id] }))
}
