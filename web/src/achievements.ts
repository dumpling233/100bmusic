import type { Album, BatchCard, RecordingIndex } from './library'
import { getCatalogMeta } from './catalogIndex'
import { decadeOf } from './topics'

const goals = [
  ['firstSong', 'songs', 1, '初次入藏', '收藏第一首歌'],
  ['firstMelody', 'melodies', 1, '灵感初现', '收藏第一张原创旋律'],
  ['versions', 'versions', 2, '一曲两版', '收藏同一首歌的 2 个录音版本'],
  ['genres', 'genres', 5, '曲风漫游', '收藏 5 种流派的录音'],
  ['regions', 'regions', 5, '环球巡演', '收藏 5 个地区的录音'],
  ['decades', 'decades', 4, '时光电台', '收藏 4 个年代的录音'],
  ['favorites', 'favorites', 10, '心选歌单', '喜欢 10 张录音或原创旋律'],
  ['album', 'albums', 1, '从头到尾', '集齐 1 张专辑的指定录音'],
  ['artists', 'artists', 20, '群星同台', '收藏 20 组歌手的录音'],
  ['melodies', 'melodies', 50, '旋律手册', '收藏 50 张原创旋律'],
  ['hundred', 'songs', 100, '百曲留声', '收藏 100 首不同的歌'],
  ['thousand', 'songs', 1000, '千曲典藏', '收藏 1,000 首不同的歌'],
] as const

export type Achievement = {
  id: (typeof goals)[number][0]
  title: string
  description: string
  current: number
  goal: number
  complete: boolean
}

function tally() {
  const ids = new Set<string>()
  const songs = new Map<string, number>()
  const artists = new Set<string>()
  const genres = new Set<string>()
  const regions = new Set<string>()
  const decades = new Set<number>()
  let versions = 0

  function add(record: RecordingIndex) {
    if (ids.has(record.recordingId)) return
    ids.add(record.recordingId)
    const count = (songs.get(record.songId) ?? 0) + 1
    songs.set(record.songId, count)
    versions = Math.max(versions, count)
    artists.add(record.artist)
    if (record.genre) genres.add(record.genre)
    if (record.region) regions.add(record.region)
    decades.add(decadeOf(record))
  }

  function snapshot(albums: readonly Album[], melodies: number, favorites: number): Achievement[] {
    const counts = {
      songs: songs.size,
      artists: artists.size,
      genres: genres.size,
      regions: regions.size,
      decades: decades.size,
      versions,
      albums: Number(
        albums.some((a) => a.recordingIds.length && a.recordingIds.every((id) => ids.has(id))),
      ),
      melodies,
      favorites,
    }
    return goals.map(([id, metric, goal, title, description]) => {
      const current = Math.min(goal, counts[metric])
      return { id, title, description, current, goal, complete: current === goal }
    })
  }

  return { add, snapshot }
}

// 展示墙先剔除已下架录音，喜欢数包含仍在曲库中的录音和原创旋律。
export function collectionAchievements(
  records: readonly RecordingIndex[],
  albums: readonly Album[],
  melodyCount: number,
  favorites: number,
) {
  const totals = tally()
  for (const record of records) totals.add(record)
  return totals.snapshot(albums, melodyCount, favorites)
}

// 使用结算事务中的最终主键与旋律总数。新卡默认未喜欢，无需读取旧卡的喜欢状态。
export function newAchievements(
  catalog: readonly RecordingIndex[],
  albums: readonly Album[],
  seen: ReadonlySet<string>,
  melodyCount: number,
  batch: readonly BatchCard[],
): Achievement[] {
  if (!batch.length) return []
  const incoming = new Set<string>()
  let tunes = 0
  for (const card of batch) {
    if ('record' in card) incoming.add(card.record.recordingId)
    else if ('entry' in card) incoming.add(card.entry.recordingId)
    else tunes++
  }
  const totals = tally()
  const additions: RecordingIndex[] = []
  // 纯旋律批次只比较旋律数量，不扫描曲库和专辑。
  const targets = incoming.size ? albums : []
  if (incoming.size) {
    const { byId } = getCatalogMeta(catalog)
    for (const id of seen) {
      const record = byId.get(id)
      if (!record) continue
      if (incoming.has(id)) additions.push(record)
      else totals.add(record)
    }
  }
  const previous = totals.snapshot(targets, melodyCount - tunes, 0)
  for (const record of additions) totals.add(record)
  return totals.snapshot(targets, melodyCount, 0).filter((a, i) => a.complete && !previous[i].complete)
}
