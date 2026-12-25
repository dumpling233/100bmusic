import { getCatalogMeta } from './catalogIndex'
import type { Melody } from './game'
import type { Owned, Recording, RecordingIndex } from './library'
import { describeMelody } from './melody'
import { itemKey, type PlaylistItem } from './playlist'

export type Track = {
  item: PlaylistItem
  title: string
  subtitle: string
  record?: Recording
  // Search columns follow catalog order, independently of collection time and playlist order.
  pending?: { entry: RecordingIndex; position: number }
  melody?: Melody
  collectedAt: number
  favorite: boolean
}

export function recordingTrack(entry: Recording | RecordingIndex, position: number, owned: Owned): Track {
  const { recordingId, collectedAt, favorite } = owned
  const base = { item: { recordingId }, collectedAt, favorite }
  return 'title' in entry
    ? { ...base, ...trackDetails(entry) }
    : { ...base, pending: { entry, position }, title: entry.artist, subtitle: '' }
}

export function melodyTrack(melody: Melody): Track {
  const { seed, favorite, collectedAt, id } = melody
  const { title, style, bpm } = describeMelody(melody)
  return {
    item: { seed },
    melody,
    favorite,
    collectedAt,
    title,
    subtitle: style + ' · ' + bpm + ' BPM · #' + String(id).padStart(5, '0'),
  }
}

export function libraryTracks(catalog: (Recording | RecordingIndex)[], owned: Owned[], melodies: Melody[]) {
  const positions = getCatalogMeta(catalog).positionById
  const tracks: Track[] = []
  for (const row of owned) {
    const position = positions.get(row.recordingId)
    if (position === undefined) continue
    tracks.push(recordingTrack(catalog[position], position, row))
  }
  for (const melody of melodies) tracks.push(melodyTrack(melody))
  tracks.sort((a, b) => b.collectedAt - a.collectedAt)
  const byKey = new Map(tracks.map((t) => [itemKey(t.item), t]))
  return { tracks, byKey }
}

function trackDetails(record: Recording) {
  return {
    record,
    title: record.title,
    subtitle: [record.artist, record.version, record.album].join(' · '),
  }
}

export function unresolved(tracks: Track[]) {
  return tracks.flatMap((t) => (t.pending ? [t.pending.entry] : []))
}

// The queue keeps all matching items, but only materializes the current window.
// resolve() returns records in the supplied ID order and skips no recording.
export function fillTracks(queue: Track[], records: Recording[], start = 0) {
  if (!records.length) return queue
  const result = queue.slice()
  let cursor = 0
  for (let i = start; i < result.length && cursor < records.length; i++) {
    const track = result[i]
    if (!track.pending) continue
    result[i] = { ...track, pending: undefined, ...trackDetails(records[cursor++]) }
  }
  return result
}

export type TrackFilter = '全部' | '真实录音' | '原创旋律' | '喜欢'

// 歌单和播放队列共用匹配规则。队列只筛出位置，仍按打开时的顺序连播。
export function trackTextMatcher(text: string, columns?: [string, string, string][]) {
  const words = text.trim().normalize('NFKC').toLowerCase().split(/\s+/)
  return (t: Track) => {
    if (!words[0]) return true
    const row = t.pending && columns?.[t.pending.position]
    const label = row && t.pending
      ? [row[0], t.pending.entry.artist, row[2], row[1]].join(' ')
      : t.title + ' ' + t.subtitle
    const info = label.normalize('NFKC').toLowerCase()
    return words.every((word) => info.includes(word))
  }
}

export function filterTracks(
  tracks: Track[],
  text: string,
  filter: TrackFilter,
  columns?: [string, string, string][],
) {
  if (!text.trim() && filter === '全部') return tracks
  const matches = trackTextMatcher(text, columns)
  return tracks.filter((t) => {
    if (
      (filter === '真实录音' && t.melody) ||
      (filter === '原创旋律' && !t.melody) ||
      (filter === '喜欢' && !t.favorite)
    )
      return false
    return matches(t)
  })
}

export function shuffleTracks(tracks: Track[]) {
  const queue = tracks.slice()
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[queue[i], queue[j]] = [queue[j], queue[i]]
  }
  return queue
}
