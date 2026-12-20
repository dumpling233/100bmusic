import type { Owned, Recording, RecordingIndex, Theme } from './library'
import { rarities, type Rarity } from './game'
import { inTheme, songCount } from './themes'

// Standard ASCII + CJK Unified Ideographs + Hiragana/Katakana + Hangul syllables are already NFKC-normalized.
// Only invoke expensive Unicode NFKC when strings contain compatibility / combining / quote code points.
function needsNFKC(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code < 0x80) continue
    if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3041 && code <= 0x3096) ||
      (code >= 0x30a1 && code <= 0x30fa) ||
      (code >= 0xac00 && code <= 0xd7a3)
    ) {
      continue
    }
    return true
  }
  return false
}

export function searchText(text: string) {
  if (!needsNFKC(text)) return text.toLowerCase()
  return text.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'")
}

// Build the normalized text only when the catalog changes, not on each key or page.
type SearchRow = RecordingIndex & Partial<Pick<Recording, 'title' | 'album' | 'version'>>
type GalleryIndex = {
  songs: number
  rows: { record: SearchRow; text: string }[]
}

const noColumnsCache = new WeakMap<SearchRow[], GalleryIndex>()
const withColumnsCache = new WeakMap<SearchRow[], WeakMap<[string, string, string][], GalleryIndex>>()

export function indexGallery(catalog: SearchRow[], columns?: [string, string, string][]): GalleryIndex {
  if (!columns) {
    const hit = noColumnsCache.get(catalog)
    if (hit) return hit
  } else {
    const hit = withColumnsCache.get(catalog)?.get(columns)
    if (hit) return hit
  }

  const len = catalog.length
  const rows = new Array<{ record: SearchRow; text: string }>(len)
  for (let i = 0; i < len; i++) {
    const record = catalog[i]
    let text = ''
    if (columns) {
      const col = columns[i]
      const raw =
        col[0] +
        ' ' +
        record.artist +
        ' ' +
        col[1] +
        ' ' +
        col[2] +
        ' ' +
        record.year +
        (record.genre ? ' ' + record.genre : '') +
        (record.region ? ' ' + record.region : '')
      text = searchText(raw)
    } else if ('title' in record) {
      const raw =
        (record.title ?? '') +
        ' ' +
        record.artist +
        ' ' +
        (record.album ?? '') +
        ' ' +
        (record.version ?? '') +
        ' ' +
        record.year +
        (record.genre ? ' ' + record.genre : '') +
        (record.region ? ' ' + record.region : '')
      text = searchText(raw)
    }
    rows[i] = { record, text }
  }

  const result: GalleryIndex = { songs: songCount(catalog), rows }
  if (!columns) {
    noColumnsCache.set(catalog, result)
  } else {
    let byColumns = withColumnsCache.get(catalog)
    if (!byColumns) {
      byColumns = new WeakMap()
      withColumnsCache.set(catalog, byColumns)
    }
    byColumns.set(columns, result)
  }
  return result
}

export function orderGallery(index: GalleryIndex, owned: Map<string, Owned>) {
  const collected: { record: SearchRow; text: string; item: Owned }[] = []
  const unseen: { record: SearchRow; text: string; item: Owned | undefined }[] = []
  const songs = new Set<string>()
  const src = index.rows
  for (let i = 0; i < src.length; i++) {
    const row = src[i]
    const item = owned.get(row.record.recordingId)
    if (item) {
      songs.add(row.record.songId)
      collected.push({ record: row.record, text: row.text, item })
    } else {
      unseen.push({ record: row.record, text: row.text, item: undefined })
    }
  }
  collected.sort((a, b) => b.item.collectedAt - a.item.collectedAt)
  const rows = new Array<{ record: SearchRow; text: string; item: Owned | undefined }>(
    collected.length + unseen.length,
  )
  for (let i = 0; i < collected.length; i++) rows[i] = collected[i]
  const offset = collected.length
  for (let i = 0; i < unseen.length; i++) rows[offset + i] = unseen[i]
  return { rows, songs: songs.size, count: collected.length }
}

export function effectiveTier(record: RecordingIndex, item?: Owned): Rarity | undefined {
  return item?.rarity ?? record.tier
}

export function searchGallery(
  gallery: ReturnType<typeof orderGallery>,
  query: string,
  theme: Theme,
  grade: string,
  filter: number,
) {
  const terms = searchText(query).split(/\s+/).filter(Boolean)
  if (!terms.length && theme === 'all' && !grade && !filter) return gallery.rows
  const src = gallery.rows
  const out: typeof src = []
  const termCount = terms.length
  for (let i = 0; i < src.length; i++) {
    const row = src[i]
    const { record, text, item } = row
    if (!inTheme(record, theme)) continue
    if (grade && effectiveTier(record, item) !== grade) continue
    if ((filter === 1 && !item) || (filter === 2 && item) || (filter === 3 && !item?.favorite)) continue
    let ok = true
    for (let t = 0; t < termCount; t++) {
      if (!text.includes(terms[t])) {
        ok = false
        break
      }
    }
    if (ok) out.push(row)
  }
  return out
}

const tierSet = new Set<string>(rarities)
const tierRank: Record<Rarity, number> = {
  N: 0,
  UC: 1,
  R: 2,
  SR: 3,
  SSR: 4,
  UR: 5,
  SP: 6,
  SSP: 7,
  SEC: 8,
}

export type GallerySort = 'default' | 'rarity' | 'popularity' | 'year-desc' | 'year-asc'

export function sortGallery(
  rows: ReturnType<typeof orderGallery>['rows'],
  sort: GallerySort,
): ReturnType<typeof orderGallery>['rows'] {
  if (sort === 'default' || rows.length < 2) return rows
  const copy = rows.slice()
  const rankOf = (row: (typeof rows)[number]) => {
    const t = effectiveTier(row.record, row.item)
    return t && tierSet.has(t) ? tierRank[t] : -1
  }
  const popOf = (row: (typeof rows)[number]) => row.record.popularity ?? -1
  if (sort === 'rarity') {
    copy.sort(
      (a, b) =>
        rankOf(b) - rankOf(a) ||
        popOf(b) - popOf(a) ||
        (b.item?.collectedAt ?? 0) - (a.item?.collectedAt ?? 0),
    )
  } else if (sort === 'popularity') {
    copy.sort(
      (a, b) =>
        popOf(b) - popOf(a) ||
        rankOf(b) - rankOf(a) ||
        (b.item?.collectedAt ?? 0) - (a.item?.collectedAt ?? 0),
    )
  } else if (sort === 'year-desc') {
    copy.sort((a, b) => b.record.year - a.record.year || popOf(b) - popOf(a))
  } else if (sort === 'year-asc') {
    copy.sort((a, b) => a.record.year - b.record.year || popOf(b) - popOf(a))
  }
  return copy
}

export function countGalleryTiers(
  rows: ReturnType<typeof orderGallery>['rows'],
): Record<Rarity, number> {
  const counts: Record<Rarity, number> = {
    N: 0,
    UC: 0,
    R: 0,
    SR: 0,
    SSR: 0,
    UR: 0,
    SP: 0,
    SSP: 0,
    SEC: 0,
  }
  for (let i = 0; i < rows.length; i++) {
    const { record, item } = rows[i]
    const t = effectiveTier(record, item)
    if (t && tierSet.has(t)) counts[t]++
  }
  return counts
}
