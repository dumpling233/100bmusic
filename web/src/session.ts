import { create } from 'zustand'
import { liveQuery } from 'dexie'
import { loadDirectory, type CatalogSource, type CatalogDirectory } from './catalogLoader'
import {
  drawPacks,
  drawIndexedPacks,
  type DrawQuantity,
  loadProfile,
  toggleWish,
  toggleMelody,
  syncRewards,
  toggleFavorite,
} from './library'
import type { Album, AlbumReward, Recording, Owned, Theme, Drawn, Receipt } from './library'
import type { Target, OpenLog, Wish } from './profile'
import type { Playlist } from './playlist'
import { level, newGame, type Pack, type Game, type Melody, type StockPack } from './game'

export type HomeFeedback = {
  id: number
  xp: number
  beforeLevel: number
  level: number
  levelUps: number
  trophies: string[]
  achievements: string[]
}

export type ArrivedPacks = {
  id: number
  packs: StockPack[]
  count: number
}

type State = {
  directory: CatalogDirectory | null
  catalogSource: CatalogSource
  latest?: ReadonlySet<string>
  catalog: Recording[]
  albums: Album[]
  rewards: AlbumReward[]
  owned: Owned[] | null
  loadingError: boolean
  busy: boolean
  error: string
  theme: Theme
  pack: Pack
  game: Game
  melodies: Melody[]
  batch: Drawn[]
  openedLabel: string
  openedAll: boolean
  wishes: Wish[]
  history: OpenLog[]
  playlists: Playlist[]
  receipt: Receipt
  homeFeedback: HomeFeedback | null
  arrivedPacks: ArrivedPacks | null
  quantity: number
  sound: boolean
}

const soundKey = '100b-music:sound'
function readSound() {
  try {
    return localStorage.getItem(soundKey) !== 'off'
  } catch {
    return true
  }
}

export const useSession = create<State>(() => ({
  directory: null,
  catalogSource: 'static',
  latest: undefined,
  catalog: [],
  albums: [],
  rewards: [],
  owned: null,
  loadingError: false,
  busy: false,
  error: '',
  theme: 'all',
  pack: 'basic',
  game: newGame(),
  receipt: { xp: 0, level: 1, levelUps: 0, trophies: [], achievements: [] },
  homeFeedback: null,
  arrivedPacks: null,
  melodies: [],
  quantity: 1,
  batch: [],
  openedLabel: '',
  openedAll: false,
  wishes: [],
  history: [],
  playlists: [],
  sound: readSound(),
}))
export const update = useSession.setState

export function recordArrivedPacks(pack: StockPack, qty = 1) {
  if (qty < 1) return
  const prev = useSession.getState().arrivedPacks
  const nextPacks = prev ? [...prev.packs] : []
  if (!nextPacks.includes(pack)) nextPacks.push(pack)
  update({
    arrivedPacks: {
      id: (prev?.id ?? 0) + 1,
      packs: nextPacks,
      count: (prev?.count ?? 0) + qty,
    },
  })
}

// All totals, eligibility checks and stable ID joins use the complete edition,
// independent of which pages of recording details have been requested.
export const recordingIndex = (state: State) => state.directory?.entries ?? state.catalog

export function setSound(sound: boolean) {
  update({ sound })
  try {
    localStorage.setItem(soundKey, sound ? 'on' : 'off')
  } catch {
    /* still toggle for this visit */
  }
}

export function startSession() {
  const controller = new AbortController()
  const { signal } = controller
  let unsubscribe: (() => void) | undefined
  const storageError = () => {
    if (!signal.aborted)
      update({ loadingError: true, error: '无法打开本地存档，请允许浏览器存储站点数据。' })
  }
  loadDirectory(signal)
    .then(async (directory) => {
      const { entries, albums, source, initial } = directory
      if (signal.aborted) return
      try {
        // Apply new album goals to existing collections before showing reward controls.
        await syncRewards(albums, entries)
        if (signal.aborted) return
        const subscription = liveQuery(loadProfile).subscribe({
          next: (snapshot) => {
            if (!signal.aborted)
              update({
                catalog: initial,
                directory: directory.shardCount ? directory : null,
                albums,
                catalogSource: source,
                latest: directory.latest,
                ...snapshot,
              })
          },
          error: storageError,
        })
        unsubscribe = () => subscription.unsubscribe()
      } catch {
        storageError()
      }
    })
    .catch(() => {
      if (!controller.signal.aborted) update({ loadingError: true, error: '曲库加载失败，请刷新后重试。' })
    })
  return () => {
    controller.abort()
    unsubscribe?.()
  }
}

export async function openPack(animationMs: number, quantity: DrawQuantity = 1, target?: Target) {
  const { busy, catalog, directory, albums, theme, pack, game } = useSession.getState()
  if (busy) return
  update({ busy: true, error: '' })
  try {
    const kind = target ? 'theme' : pack
    const expectedStock = quantity === 'all' ? game.stock : undefined
    const [{ batch, receipt, label, quantity: opened }] = await Promise.all([
      directory
        ? drawIndexedPacks(
            directory.entries,
            albums,
            theme,
            kind,
            quantity,
            Math.random,
            target,
            directory.resolve,
            expectedStock,
          )
        : drawPacks(catalog, albums, theme, kind, quantity, Math.random, target, expectedStock),
      new Promise((resolve) => window.setTimeout(resolve, animationMs)),
    ])
    if (batch.length) {
      const prev = useSession.getState().homeFeedback
      const homeFeedback: HomeFeedback | null =
        receipt.xp > 0
          ? {
              id: (prev?.id ?? 0) + 1,
              xp: (prev?.xp ?? 0) + receipt.xp,
              beforeLevel: prev ? prev.beforeLevel : level(game),
              level: receipt.level,
              levelUps: (prev?.levelUps ?? 0) + receipt.levelUps,
              trophies: [...new Set([...(prev?.trophies ?? []), ...receipt.trophies])],
              achievements: [...new Set([...(prev?.achievements ?? []), ...receipt.achievements])],
            }
          : prev
      update({
        batch,
        receipt,
        homeFeedback,
        quantity: opened,
        openedLabel: label,
        openedAll: quantity === 'all',
      })
    } else
      update({
        error:
          target?.kind === 'wishes' ? '心愿单里没有待收集的录音了。' : '这个卡包已集齐，来看看其他主题吧。',
      })
  } catch (e) {
    update({
      error:
        e instanceof Error && e.name === 'Error'
          ? e.message
          : '未能保存本次收藏，请检查浏览器存储空间后重试。',
    })
  } finally {
    update({ busy: false })
  }
}

export async function like(id: string) {
  try {
    await toggleFavorite(id)
  } catch {
    update({ error: '喜欢标记未保存，请稍后重试。' })
  }
}
export async function likeMelody(id: number, seed?: number) {
  try {
    await toggleMelody(id, seed)
  } catch {
    update({ error: '喜欢标记未保存，请稍后重试。' })
  }
}

export async function wish(id: string) {
  try {
    await toggleWish(recordingIndex(useSession.getState()), id)
  } catch (error) {
    update({ error: error instanceof Error ? error.message : '心愿单未保存，请稍后重试。' })
  }
}
