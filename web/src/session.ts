import { create } from 'zustand'
import { liveQuery } from 'dexie'
import { getCatalogMeta } from './catalogIndex'
import { loadDirectory, loadDirectoryFast, type CatalogSource, type CatalogDirectory } from './catalogLoader'
import {
  drawPacks,
  drawInstantIndexedPacks,
  type BatchCard,
  type DrawQuantity,
  loadProfile,
  toggleWish,
  toggleMelody,
  syncRewards,
  toggleFavorite,
} from './library'
import type { Album, AlbumReward, Recording, Owned, Theme, Receipt } from './library'
import type { Target, OpenLog, Wish } from './profile'
import type { Playlist } from './playlist'
import { level, newGame, type Pack, type Game, type Melody, type StockPack } from './game'
import { dismissNotificationByKey, notify } from './notifications'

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
  batch: BatchCard[]
  openedLabel: string
  openedAll: boolean
  wishes: Wish[]
  history: OpenLog[]
  playlists: Playlist[]
  receipt: Receipt
  homeFeedback: HomeFeedback | null
  trophyCelebration: string[]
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
  trophyCelebration: [],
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

let announcedFeedbackId = 0

export function announceHomeFeedback(feedback: HomeFeedback) {
  if (feedback.id === announcedFeedbackId) return
  announcedFeedbackId = feedback.id

  if (feedback.levelUps > 0) {
    notify({
      kind: 'level',
      title: '升至 Lv. ' + feedback.level + ' · 宝箱 +' + feedback.levelUps,
      badge: '+' + feedback.xp + ' XP',
      dedupeKey: 'home-level',
    })
  } else if (feedback.xp > 0) {
    notify({
      kind: 'xp',
      title: '+' + feedback.xp + ' XP',
      detail: 'Lv. ' + feedback.level,
      dedupeKey: 'home-xp',
    })
  }

  if (feedback.achievements.length === 1) {
    notify({
      kind: 'medal',
      title: '成就 · ' + feedback.achievements[0],
      dedupeKey: 'home-medal:' + feedback.achievements[0],
    })
  } else if (feedback.achievements.length > 1) {
    notify({
      kind: 'medal',
      title: '点亮 ' + feedback.achievements.length + ' 枚成就',
      detail:
        feedback.achievements.slice(0, 2).join(' · ') +
        (feedback.achievements.length > 2 ? ' 等' : ''),
      dedupeKey: 'home-medal-batch',
    })
  }
}

useSession.subscribe((state, prev) => {
  if (state.error !== prev.error || state.loadingError !== prev.loadingError) {
    if (state.error && !state.loadingError) {
      const message = state.error
      notify({
        kind: 'error',
        title: message,
        dedupeKey: 'session-error',
        onDismiss: () => {
          if (useSession.getState().error === message) update({ error: '' })
        },
      })
    } else {
      dismissNotificationByKey('session-error')
    }
  }

  if (!state.homeFeedback) {
    announcedFeedbackId = 0
  } else if (state.batch.length === 0 && state.trophyCelebration.length === 0) {
    announceHomeFeedback(state.homeFeedback)
  }
})

export function recordArrivedPacks(pack: StockPack, qty = 1, mode: 'add' | 'replace' = 'add') {
  if (qty < 1) return
  // 全部置换后只播报本次换入数量，避免把已经回收的补给也记作新增。
  const prev = mode === 'add' ? useSession.getState().arrivedPacks : null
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

let catalogPromise: Promise<void> | null = null

export function startSession() {
  const controller = new AbortController()
  const { signal } = controller
  let unsubscribe: (() => void) | undefined
  const storageError = () => {
    if (!signal.aborted)
      update({ loadingError: true, error: '无法打开本地存档，请允许浏览器存储站点数据。' })
  }

  const applyDirectory = async (directory: CatalogDirectory, sync = true) => {
    const { entries, albums, source, initial } = directory
    if (signal.aborted) return
    update({
      catalog: initial,
      directory: directory.shardCount ? directory : null,
      albums,
      catalogSource: source,
      latest: directory.latest,
    })
    // 空闲时预热 7.7 万曲基础索引（byId / positionById / tierOf / allByTier），让首次开包与切页零延迟。
    const warm = () => {
      if (!signal.aborted) getCatalogMeta(entries)
    }
    if (typeof requestIdleCallback === 'function') requestIdleCallback(warm, { timeout: 1200 })
    else globalThis.setTimeout(warm, 80)
    if (sync) {
      await syncRewards(albums, entries)
    }
  }

  const startProfileSubscription = () => {
    if (signal.aborted || unsubscribe) return
    const subscription = liveQuery(loadProfile).subscribe({
      next: (snapshot) => {
        if (!signal.aborted) update(snapshot)
      },
      error: storageError,
    })
    unsubscribe = () => subscription.unsubscribe()
  }

  const hasCustomRoster = !!import.meta.env.VITE_ROSTER_URL?.trim()

  if (hasCustomRoster) {
    // 外置名录模式保持先校验名录再订阅存档，确保跨版本切换测试行为一致。
    const pending = loadDirectory(signal)
      .then(async (directory) => {
        if (signal.aborted) return
        try {
          await syncRewards(directory.albums, directory.entries)
          if (signal.aborted) return
          const subscription = liveQuery(loadProfile).subscribe({
            next: (snapshot) => {
              if (!signal.aborted)
                update({
                  catalog: directory.initial,
                  directory: directory.shardCount ? directory : null,
                  albums: directory.albums,
                  catalogSource: directory.source,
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
    catalogPromise = pending
  } else {
    // 默认极速首屏模式：本地存档与 SWR/Worker 曲库并行加载，约 5ms 立即呈现 3D 主页、市场与奖杯，零白屏等待！
    startProfileSubscription()
    const pending = loadDirectoryFast(signal, (fresh) => {
      void applyDirectory(fresh, true).catch(() => {})
    })
      .then(async (directory) => {
        if (signal.aborted) return
        try {
          await applyDirectory(directory, true)
        } catch {
          storageError()
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) update({ loadingError: true, error: '曲库加载失败，请刷新后重试。' })
      })
    catalogPromise = pending
  }

  return () => {
    controller.abort()
    unsubscribe?.()
  }
}

const REVEAL_PAGE_SIZE = 60

export async function openPack(animationMs: number, quantity: DrawQuantity = 1, target?: Target) {
  const initial = useSession.getState()
  if (initial.busy) return
  update({ busy: true, error: '' })
  try {
    const animWait =
      animationMs > 0
        ? new Promise<void>((resolve) => globalThis.setTimeout(resolve, animationMs))
        : Promise.resolve()

    // 若用户在首屏前 200ms 极速点击开包，在 3D 拆包动画播放期间平滑等待后台曲库就绪。
    if (!recordingIndex(useSession.getState()).length && catalogPromise) {
      await catalogPromise
    }
    const { catalog, directory, albums, theme, pack, game } = useSession.getState()
    if (!directory && !catalog.length) {
      throw new Error('曲库仍在加载中，请稍候再试。')
    }

    const kind = target ? 'theme' : pack
    const expectedStock = quantity === 'all' ? game.stock : undefined

    const drawResult = directory
      ? await drawInstantIndexedPacks(
          directory.entries,
          albums,
          theme,
          kind,
          quantity,
          Math.random,
          target,
          directory.peek,
          expectedStock,
        )
      : await drawPacks(catalog, albums, theme, kind, quantity, Math.random, target, expectedStock)

    const isBulk = quantity === 'all' || (typeof quantity === 'number' && quantity > 1)

    // 拆包过场期间在后台预热首屏卡片分片，绝不阻塞切入翻卡页。
    if (directory && drawResult.batch.length) {
      const firstPage = isBulk ? drawResult.batch.slice(0, REVEAL_PAGE_SIZE) : drawResult.batch
      const pendingIds: string[] = []
      for (let i = 0; i < firstPage.length; i++) {
        const card = firstPage[i]
        if ('entry' in card) pendingIds.push(card.entry.recordingId)
      }
      if (pendingIds.length) {
        const prefetch = directory.resolveStream
          ? directory.resolveStream(pendingIds, () => {})
          : directory.resolve(pendingIds)
        void prefetch.catch(() => {})
      }
    }

    await animWait

    // 将过场期间已下载完毕的卡片同步升格为完整录音，尽量减少占位态闪烁。
    const finalBatch: BatchCard[] =
      directory?.peek && drawResult.batch.length
        ? drawResult.batch.map((card) => {
            if (!('entry' in card)) return card
            const hydrated = directory.peek!(card.entry.recordingId)
            return hydrated ? { record: hydrated, rarity: card.rarity } : card
          })
        : drawResult.batch

    const { receipt, label, quantity: opened } = drawResult
    if (finalBatch.length) {
      const rawPrev = useSession.getState().homeFeedback
      const prev = rawPrev && rawPrev.id !== announcedFeedbackId ? rawPrev : null
      const homeFeedback: HomeFeedback | null =
        receipt.xp > 0
          ? {
              id: (rawPrev?.id ?? 0) + 1,
              xp: (prev?.xp ?? 0) + receipt.xp,
              beforeLevel: prev ? prev.beforeLevel : level(game),
              level: receipt.level,
              levelUps: (prev?.levelUps ?? 0) + receipt.levelUps,
              trophies: [...new Set([...(prev?.trophies ?? []), ...receipt.trophies])],
              achievements: [...new Set([...(prev?.achievements ?? []), ...receipt.achievements])],
            }
          : rawPrev
      update({
        batch: finalBatch,
        receipt,
        trophyCelebration: [...new Set([...useSession.getState().trophyCelebration, ...receipt.trophies])],
        homeFeedback,
        quantity: opened,
        openedLabel: label,
        openedAll: isBulk,
        busy: false,
      })
    } else {
      update({
        error:
          target?.kind === 'wishes' ? '心愿单里没有待收集的录音了。' : '这个卡包已集齐，来看看其他主题吧。',
        busy: false,
      })
    }
  } catch (e) {
    update({
      error:
        e instanceof Error && e.name === 'Error'
          ? e.message
          : '未能保存本次收藏，请检查浏览器存储空间后重试。',
      busy: false,
    })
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
  const state = useSession.getState()
  const wasWished = state.wishes.some((item) => item.recordingId === id)
  try {
    await toggleWish(recordingIndex(state), id)
    const record =
      state.directory?.peek?.(id) ?? state.catalog.find((item) => item.recordingId === id)
    notify({
      kind: wasWished ? 'info' : 'success',
      title: wasWished ? '已移出心愿单' : '已加入心愿单',
      detail: record?.title ? '《' + record.title + '》' : undefined,
      dedupeKey: 'wish',
    })
  } catch (error) {
    update({ error: error instanceof Error ? error.message : '心愿单未保存，请稍后重试。' })
  }
}
