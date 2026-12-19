import type { Owned, RecordingIndex, Theme } from './library'
import { fastThemeProgress, getCatalogMeta } from './catalogIndex'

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
  return getCatalogMeta(records).songCount
}

export function hashId(id: string) {
  let n = 0
  for (const char of id) n = (Math.imul(n, 31) + char.charCodeAt(0)) >>> 0
  return n
}

export function themeProgress(catalog: RecordingIndex[], owned: Owned[] | null) {
  return fastThemeProgress(catalog, owned)
}
