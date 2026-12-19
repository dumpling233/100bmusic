// 旋律编号可能因合并存档而改变，歌单始终引用稳定的种子。
export type PlaylistItem = { recordingId: string } | { seed: number }
export type Playlist = {
  id: string
  name: string
  createdAt: number
  items: PlaylistItem[]
}

export const PLAYLIST_NAME_LIMIT = 40

export function isPlaylistName(name: unknown): name is string {
  return (
    typeof name === 'string' &&
    name === name.trim() &&
    name.length > 0 &&
    name.length <= PLAYLIST_NAME_LIMIT &&
    !/\p{Cc}/u.test(name)
  )
}

export function isPlaylistItem(value: unknown): value is PlaylistItem {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 1)
    return false
  if ('recordingId' in value) return typeof value.recordingId === 'string' && !!value.recordingId
  return (
    'seed' in value &&
    typeof value.seed === 'number' &&
    Number.isInteger(value.seed) &&
    value.seed >= 0 &&
    value.seed <= 0xffffffff
  )
}

export function itemKey(item: PlaylistItem): string {
  return 'recordingId' in item ? 'r:' + item.recordingId : 'm:' + item.seed
}

export function appendUniqueItems(current: PlaylistItem[], incoming: PlaylistItem[]): PlaylistItem[] {
  const items = [...current]
  const seen = new Set(current.map(itemKey))
  for (const item of incoming) {
    const key = itemKey(item)
    if (seen.has(key)) continue
    seen.add(key)
    items.push(item)
  }
  return items
}
