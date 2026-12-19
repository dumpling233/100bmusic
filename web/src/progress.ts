import type { Album, AlbumReward, Owned } from './library'
import { albumThreshold } from './library'

export function getProgress(albums: Album[], owned: Map<string, Owned>, rewards: AlbumReward[]) {
  const byAlbum = new Map(rewards.map((reward) => [reward.albumId, reward]))
  return albums.map((album) => {
    const reward = byAlbum.get(album.albumId)
    const missing = album.recordingIds.filter((id) => !owned.has(id))
    const count = album.trackCount - missing.length
    return {
      album,
      count,
      missing,
      reward,
      threshold: albumThreshold(album.trackCount),
      complete: missing.length === 0,
      canChoose: !!reward && !reward.claimedRecordingId && missing.length > 0,
    }
  })
}

export type AlbumProgress = ReturnType<typeof getProgress>[number]
