import type { Game, Melody, Rarity } from './game'
import type { AlbumReward, Owned } from './library'
import type { Playlist } from './playlist'
import type { Facets } from './topics'

export const HISTORY_LIMIT = 100

export type Target =
  { kind: 'artist'; artist: string } | { kind: 'wishes' } | { kind: 'topic'; facets: Facets }
export type Wish = { recordingId: string; addedAt: number }
export type OpenLog = {
  id: string
  openedAt: number
  label: string
  quantity: number
  xp: number
  cards: ({ rarity: Rarity; recordingId: string } | { rarity: Rarity; seed: number })[]
}

export type Snapshot = {
  owned: Owned[]
  rewards: AlbumReward[]
  melodies: Melody[]
  game: Game & { melodySalt?: number }
  wishes: Wish[]
  history: OpenLog[]
  playlists: Playlist[]
}
