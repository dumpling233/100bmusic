import type { Owned, RecordingIndex, Theme } from './library'

export const packs = [
  { id: 'all', label: '全曲精选', tint: '#be9aff', hue: 0 },
  { id: 'mandarin', label: '华语流行', tint: '#ff90bc', hue: 53 },
  { id: 'global', label: '欧美经典', tint: '#78c7ff', hue: -47 },
  { id: 'asia', label: '日韩流行', tint: '#61e2ce', hue: -105 },
  { id: 'scores', label: '影视游戏', tint: '#ffb571', hue: 122 },
] as const

export function inTheme(record: RecordingIndex, theme: Theme) {
  return theme === 'all' || record.themes.includes(theme)
}

export function songCount(records: RecordingIndex[]) {
  return new Set(records.map((r) => r.songId)).size
}

export function hashId(id: string) {
  let n = 0
  for (const char of id) n = (Math.imul(n, 31) + char.charCodeAt(0)) >>> 0
  return n
}

export function themeProgress(catalog: RecordingIndex[], owned: Owned[] | null) {
  const ids = new Set(owned?.map((o) => o.recordingId))
  const totals = new Map(packs.map(({ id }) => [id, { count: 0, total: 0 }]))
  for (const record of catalog) {
    const acquired = Number(ids.has(record.recordingId))
    const all = totals.get('all')!
    all.total++
    all.count += acquired
    for (const theme of record.themes) {
      const item = totals.get(theme)!
      item.total++
      item.count += acquired
    }
  }
  return packs.map(({ id }) => totals.get(id)!)
}
