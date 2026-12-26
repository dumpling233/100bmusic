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

export type ArtistGroup<T extends RecordingIndex = RecordingIndex> = {
  name: string
  normalized: string
  tracks: T[]
}

export type ArtistIndex<T extends RecordingIndex = RecordingIndex> = {
  byName: Map<string, T[]>
  list: ArtistGroup<T>[]
}

export type ArtistMeta = {
  primaryRegion: string
  regions: string[]
  primaryGenre: string
  genres: string[]
  yearMin: number
  yearMax: number
  decades: number[]
  themes: Exclude<Theme, 'all'>[]
}

export type FacetCounts = {
  genre: [string, number][]
  region: [string, number][]
  decade: [string, number][]
}

export type TopicCombo = {
  region: string
  genre: string
  decade: number
  ids: string[]
}

export type CatalogMeta<T extends RecordingIndex = RecordingIndex> = {
  byId: Map<string, T>
  positionById: Map<string, number>
  tierOf: Uint8Array
  themeTotals: Record<Theme, number>
  songCount: number
  allByTier: TierIndexBuckets<T>
  themeBuckets: (theme: Theme) => TierIndexBuckets<T>
  scopedBuckets: (pack: Pack, albums: readonly Album[]) => TierIndexBuckets<T>
  warmScopedBuckets: (kinds: readonly Pack[], albums: readonly Album[]) => void
  packBuckets: (pack: Pack, albums: readonly Album[]) => PackBucketSplit<T>
  bySongId: () => Map<string, T[]>
  artistGroups: () => ArtistIndex<T>
  readonly artistMeta: Map<string, ArtistMeta>
  baseFacets: () => FacetCounts
  topicCombos: () => TopicCombo[]
}

const tierLookup = new Map<string, number>(rarities.map((r, i) => [r, i]))
const cache = new WeakMap<readonly RecordingIndex[], CatalogMeta>()
const emptySet = new Set<string>()

function isGlobalPack(pack: Pack): boolean {
  return (
    pack === 'basic' ||
    pack === 'mix' ||
    pack === 'rare' ||
    pack === 'studio' ||
    pack === 'mega' ||
    pack === 'gold' ||
    pack === 'theme'
  )
}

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

/**
 * Counts unique songIds without allocating a full CatalogMeta object on temporary filtered slices.
 */
export function countUniqueSongs(records: readonly RecordingIndex[]): number {
  const cached = cache.get(records)
  if (cached) return cached.songCount
  const len = records.length
  if (len <= 1) return len
  const songs = new Set<string>()
  for (let i = 0; i < len; i++) {
    songs.add(records[i].songId)
  }
  return songs.size
}

export function getCatalogMeta<T extends RecordingIndex>(catalog: readonly T[]): CatalogMeta<T> {
  const existing = cache.get(catalog)
  if (existing) return existing as CatalogMeta<T>

  const len = catalog.length
  const byId = new Map<string, T>()
  const positionById = new Map<string, number>()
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
    positionById.set(item.recordingId, i)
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

  const scopedCache = new Map<string, TierIndexBuckets<T>>()
  const splitCache = new Map<string, PackBucketSplit<T>>()
  const albumKeyCache = new WeakMap<readonly Album[], { key: string; targets: Set<string> }>()
  let songMap: Map<string, T[]> | undefined
  let artists: ArtistIndex<T> | undefined
  let cachedArtistMeta: Map<string, ArtistMeta> | undefined
  let cachedFacets: FacetCounts | undefined
  let cachedCombos: TopicCombo[] | undefined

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

  function scopedKey(pack: Pack, albums: readonly Album[]) {
    if (pack === 'album') {
      const info = getAlbumInfo(albums)
      return { key: `${pack}:${info.key}`, targets: info.targets as ReadonlySet<string> }
    }
    return { key: pack, targets: emptySet as ReadonlySet<string> }
  }

  // Builds all uncached scoped pack buckets needed by a batch open in ONE single pass over catalog.
  function warmScopedBuckets(kinds: readonly Pack[], albums: readonly Album[]) {
    const pending: { pack: Pack; key: string; buckets: TierIndexBuckets<T> }[] = []
    let albumTargets: ReadonlySet<string> = emptySet
    const queued = new Set<string>()
    for (let i = 0; i < kinds.length; i++) {
      const pack = kinds[i]
      if (isGlobalPack(pack)) continue
      const { key, targets } = scopedKey(pack, albums)
      if (scopedCache.has(key) || queued.has(key)) continue
      queued.add(key)
      if (pack === 'album') albumTargets = targets
      pending.push({ pack, key, buckets: emptyBuckets<T>() })
    }
    if (!pending.length) return
    const pendingCount = pending.length
    for (let i = 0; i < len; i++) {
      const item = catalog[i]
      const tIdx = tierOf[i]
      for (let k = 0; k < pendingCount; k++) {
        const entry = pending[k]
        if (matchesPackEntry(item, entry.pack, albumTargets)) {
          pushTiered(entry.buckets, item, tIdx)
        }
      }
    }
    for (let k = 0; k < pendingCount; k++) {
      scopedCache.set(pending[k].key, pending[k].buckets)
    }
  }

  function scopedBuckets(pack: Pack, albums: readonly Album[]): TierIndexBuckets<T> {
    if (isGlobalPack(pack)) return allByTier
    const { key } = scopedKey(pack, albums)
    const hit = scopedCache.get(key)
    if (hit) return hit
    warmScopedBuckets([pack], albums)
    return scopedCache.get(key)!
  }

  const empty = emptyBuckets<T>()

  function packBuckets(pack: Pack, albums: readonly Album[]): PackBucketSplit<T> {
    if (isGlobalPack(pack)) {
      return { scoped: allByTier, other: empty }
    }
    const { key, targets } = scopedKey(pack, albums)
    const hit = splitCache.get(key)
    if (hit) return hit

    const scoped = scopedCache.get(key) ?? emptyBuckets<T>()
    const buildScoped = !scopedCache.has(key)
    const other = emptyBuckets<T>()
    for (let i = 0; i < len; i++) {
      const item = catalog[i]
      const tIdx = tierOf[i]
      if (matchesPackEntry(item, pack, targets)) {
        if (buildScoped) pushTiered(scoped, item, tIdx)
      } else {
        pushTiered(other, item, tIdx)
      }
    }
    if (buildScoped) scopedCache.set(key, scoped)
    const split = { scoped, other }
    splitCache.set(key, split)
    return split
  }

  function bySongId(): Map<string, T[]> {
    if (songMap) return songMap
    songMap = new Map()
    for (let i = 0; i < len; i++) {
      const item = catalog[i]
      const list = songMap.get(item.songId)
      if (list) list.push(item)
      else songMap.set(item.songId, [item])
    }
    return songMap
  }

  function artistGroups(): ArtistIndex<T> {
    if (artists) return artists
    const byName = new Map<string, T[]>()
    for (let i = 0; i < len; i++) {
      const item = catalog[i]
      const list = byName.get(item.artist)
      if (list) list.push(item)
      else byName.set(item.artist, [item])
    }
    const list: ArtistGroup<T>[] = []
    for (const [name, tracks] of byName) {
      list.push({ name, normalized: name.normalize('NFKC').toLowerCase(), tracks })
    }
    artists = { byName, list }
    return artists
  }

  function sortCountsDesc(counts: Map<string, number>): string[] {
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
      .map(([key]) => key)
  }

  function getArtistMetaMap(): Map<string, ArtistMeta> {
    if (cachedArtistMeta) return cachedArtistMeta
    const groups = artistGroups().list
    const map = new Map<string, ArtistMeta>()
    for (let i = 0; i < groups.length; i++) {
      const { name, tracks } = groups[i]
      const regionCounts = new Map<string, number>()
      const genreCounts = new Map<string, number>()
      const themeCounts = new Map<Exclude<Theme, 'all'>, number>()
      const decadeSet = new Set<number>()
      let yearMin = Infinity
      let yearMax = -Infinity
      for (let j = 0; j < tracks.length; j++) {
        const r = tracks[j]
        if (r.region) regionCounts.set(r.region, (regionCounts.get(r.region) ?? 0) + 1)
        if (r.genre) genreCounts.set(r.genre, (genreCounts.get(r.genre) ?? 0) + 1)
        if (r.year < yearMin) yearMin = r.year
        if (r.year > yearMax) yearMax = r.year
        decadeSet.add(Math.floor(r.year / 10) * 10)
        const tList = r.themes
        for (let k = 0; k < tList.length; k++) {
          const th = tList[k]
          themeCounts.set(th, (themeCounts.get(th) ?? 0) + 1)
        }
      }
      const regions = sortCountsDesc(regionCounts)
      const genres = sortCountsDesc(genreCounts)
      const themes = [...themeCounts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([th]) => th)
      const decades = [...decadeSet].sort((a, b) => a - b)
      map.set(name, {
        primaryRegion: regions[0] ?? '',
        regions,
        primaryGenre: genres[0] ?? '',
        genres,
        yearMin: Number.isFinite(yearMin) ? yearMin : 0,
        yearMax: Number.isFinite(yearMax) ? yearMax : 0,
        decades,
        themes,
      })
    }
    cachedArtistMeta = map
    return map
  }

  function baseFacets(): FacetCounts {
    if (cachedFacets) return cachedFacets
    const genreMap = new Map<string, number>()
    const regionMap = new Map<string, number>()
    const decadeMap = new Map<string, number>()
    for (let i = 0; i < len; i++) {
      const r = catalog[i]
      if (r.genre !== undefined) genreMap.set(r.genre, (genreMap.get(r.genre) ?? 0) + 1)
      if (r.region !== undefined) regionMap.set(r.region, (regionMap.get(r.region) ?? 0) + 1)
      const decKey = String(Math.floor(r.year / 10) * 10)
      decadeMap.set(decKey, (decadeMap.get(decKey) ?? 0) + 1)
    }
    cachedFacets = {
      genre: [...genreMap].sort(([a], [b]) => a.localeCompare(b, 'zh-CN')),
      region: [...regionMap].sort(([a], [b]) => a.localeCompare(b, 'zh-CN')),
      decade: [...decadeMap].sort(([a], [b]) => Number(b) - Number(a)),
    }
    return cachedFacets
  }

  function topicCombos(): TopicCombo[] {
    if (cachedCombos) return cachedCombos
    const byKey = new Map<string, TopicCombo>()
    for (let i = 0; i < len; i++) {
      const r = catalog[i]
      if (!r.region || !r.genre) continue
      const decade = Math.floor(r.year / 10) * 10
      const key = r.region + '\0' + r.genre + '\0' + decade
      const hit = byKey.get(key)
      if (hit) hit.ids.push(r.recordingId)
      else byKey.set(key, { region: r.region, genre: r.genre, decade, ids: [r.recordingId] })
    }
    cachedCombos = [...byKey.values()]
    return cachedCombos
  }

  const meta: CatalogMeta<T> = {
    byId,
    positionById,
    tierOf,
    themeTotals,
    songCount: songs.size,
    allByTier,
    themeBuckets,
    scopedBuckets,
    warmScopedBuckets,
    packBuckets,
    bySongId,
    artistGroups,
    get artistMeta() {
      return getArtistMetaMap()
    },
    baseFacets,
    topicCombos,
  }
  cache.set(catalog, meta as CatalogMeta)
  return meta
}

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
