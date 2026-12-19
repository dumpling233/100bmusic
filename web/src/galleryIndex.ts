import type { Owned, Recording, RecordingIndex, Theme } from './library'
import { rarities, type Rarity } from './game'
import { inTheme, songCount } from './themes'

function searchText(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'")
}

// Build the normalized text only when the catalog changes, not on each key or page.
type SearchRow = RecordingIndex & Partial<Pick<Recording, 'title' | 'album' | 'version'>>

export function indexGallery(catalog: SearchRow[], columns?: [string, string, string][]) {
  return {
    songs: songCount(catalog),
    rows: catalog.map((record, i) => ({
      record,
      text:
        !columns && !('title' in record)
          ? ''
          : searchText(
              [
                columns?.[i][0] ?? record.title,
                record.artist,
                columns?.[i][1] ?? record.album,
                columns?.[i][2] ?? record.version,
                record.year,
                record.genre,
                record.region,
              ].join(' '),
            ),
    })),
  }
}

export function orderGallery(index: ReturnType<typeof indexGallery>, owned: Map<string, Owned>) {
  const collected = []
  const unseen = []
  const songs = new Set<string>()
  for (const row of index.rows) {
    const item = owned.get(row.record.recordingId)
    if (item) {
      songs.add(row.record.songId)
      collected.push({ ...row, item })
    } else unseen.push({ ...row, item })
  }
  collected.sort((a, b) => b.item.collectedAt - a.item.collectedAt)
  return { rows: [...collected, ...unseen], songs: songs.size, count: collected.length }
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
  return gallery.rows.filter(({ record, text, item }) => {
    if (!inTheme(record, theme) || (grade && effectiveTier(record, item) !== grade)) return false
    if ((filter === 1 && !item) || (filter === 2 && item) || (filter === 3 && !item?.favorite)) return false
    return terms.every((term) => text.includes(term))
  })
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
  for (const { record, item } of rows) {
    const t = effectiveTier(record, item)
    if (t && rarities.includes(t)) counts[t]++
  }
  return counts
}
