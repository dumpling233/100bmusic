// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import Dexie from 'dexie'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { serializeBackup } from './backup'
import { Card } from './Card'
import { countUniqueSongs, getCatalogMeta } from './catalogIndex'
import {
  PACK_SEAM_Y,
  computeOpenBodyPose,
  mat4Model,
  mat4Perspective,
  projectLocalPoint,
} from './packMesh3d'
import { Pack3D } from './Pack3D'
import { loadDirectoryFast, type CatalogDirectory } from './catalogLoader'
import {
  DetailOverlay,
  captureDetailOrigin,
  consumeCapturedOrigin,
  originFromElement,
} from './DetailOverlay'
import { searchText } from './galleryIndex'
import { newGame, packSizes } from './game'
import type { Album, Recording, RecordingIndex } from './library'
import { Reveal } from './Reveal'
import { update } from './session'

const sampleRecords: Recording[] = Array.from({ length: 120 }, (_, i) => ({
  songId: 's' + Math.floor(i / 2),
  recordingId: 'r' + i,
  title: '曲目 ' + i,
  album: '专辑 ' + (i % 5),
  version: i % 2 ? '现场版' : '录音室版',
  track: 1 + (i % 12),
  artist: '歌手 ' + (i % 10),
  year: 1990 + (i % 35),
  genre: i % 3 === 0 ? '流行' : i % 3 === 1 ? '摇滚' : '电子',
  region: i % 2 === 0 ? '华语' : '欧美',
  themes: [i % 4 === 0 ? 'mandarin' : i % 4 === 1 ? 'global' : i % 4 === 2 ? 'asia' : 'scores'],
  tier: i % 5 === 0 ? 'UR' : i % 5 === 1 ? 'SSR' : i % 5 === 2 ? 'SR' : i % 5 === 3 ? 'R' : 'UC',
}))

const sampleIndex: RecordingIndex[] = sampleRecords.map(
  ({ recordingId, songId, artist, year, genre, region, themes, tier }) => ({
    recordingId,
    songId,
    artist,
    year,
    genre,
    region,
    themes,
    tier,
  }),
)

const sampleAlbums: Album[] = [
  {
    albumId: 'alb-1',
    title: '专辑 0',
    artist: '歌手 0',
    year: 1990,
    trackCount: 3,
    recordingIds: ['r0', 'r1', 'r2'],
  },
]

const originalIDB = Dexie.dependencies.indexedDB

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('scrollTo', vi.fn())
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  Dexie.dependencies.indexedDB = originalIDB
})

it('drawInstantIndexedPacks 批量开 100+ 包瞬间原子落库，完全不触发分片详情下载', async () => {
  Dexie.dependencies.indexedDB = new IDBFactory()
  vi.resetModules()
  const lib = await import('./library')

  // 注入 120 包多类型库存（清零默认 10 包基础包后再设精确库存）
  const snapshot = await lib.loadProfile()
  snapshot.game.stock = {
    ...newGame().stock,
    basic: 40,
    rare: 25,
    gold: 15,
    mix: 20,
    mandarin: 10,
    retro: 10,
  }
  await lib.restoreBackup(serializeBackup(snapshot), 'overwrite', sampleIndex, sampleAlbums)

  const t0 = performance.now()
  const result = await lib.drawInstantIndexedPacks(sampleIndex, sampleAlbums, 'all', 'basic', 'all')
  const elapsed = performance.now() - t0

  expect(result.quantity).toBe(120)
  expect(result.batch.length).toBeGreaterThan(200)
  // 真实录音以轻量 entry 形式直接返回，无需等待分片 resolve
  expect(result.batch.some((c) => 'entry' in c)).toBe(true)
  expect(elapsed).toBeLessThan(1500)

  const profile = await lib.loadProfile()
  expect(profile.game.opened).toBe(120)
  expect(profile.game.stock.basic).toBe(0)
  expect(profile.game.stock.mix).toBe(0)
  expect(profile.game.stock.retro).toBe(0)
  // 原有 15 包黄金包全部开启，跨级新奖励的黄金包保留在库存中待下次开启
  expect(profile.game.stock.gold).toBeLessThan(15)
  expect(profile.owned.length + profile.melodies.length).toBeGreaterThan(0)
  expect(profile.history.length).toBeGreaterThan(0)
  expect(profile.history.length).toBeLessThanOrEqual(100)
})

it('openPack 批量全开不阻塞在慢速分片上，且后台仅预取第 1 页录音详情', async () => {
  Dexie.dependencies.indexedDB = new IDBFactory()
  vi.resetModules()
  const lib = await import('./library')
  const session = await import('./session')

  const snapshot = await lib.loadProfile()
  snapshot.game.stock = { ...newGame().stock, basic: 0, mix: 25 }
  await lib.restoreBackup(serializeBackup(snapshot), 'overwrite', sampleIndex, sampleAlbums)
  const stockGame = snapshot.game

  const requestedIds: string[] = []
  let resolveSlowStream: (() => void) | undefined
  const slowDirectory: CatalogDirectory = {
    entries: sampleIndex,
    albums: sampleAlbums,
    source: 'shards',
    shardCount: 10,
    initial: [],
    peek: () => undefined,
    resolve: vi.fn(async () => []),
    resolveStream: vi.fn(async (ids) => {
      requestedIds.push(...ids)
      await new Promise<void>((r) => {
        resolveSlowStream = r
      })
      return { failed: [] }
    }),
  }

  session.update({
    catalog: [],
    directory: slowDirectory,
    albums: sampleAlbums,
    owned: [],
    melodies: [],
    game: stockGame,
    pack: 'mix',
    sound: false,
    busy: false,
  })

  const t0 = performance.now()
  await session.openPack(0, 'all')
  const elapsed = performance.now() - t0

  const state = session.useSession.getState()
  expect(state.busy).toBe(false)
  expect(state.openedAll).toBe(true)
  expect(state.quantity).toBe(25)
  expect(state.batch).toHaveLength(25 * packSizes.mix)
  // 含 660ms 过场，实际总耗时应远小于 2s，不等慢速分片完成即进入翻牌页
  expect(elapsed).toBeLessThan(2000)
  // 后台仅预取首页（至多 60 张）的去重录音 ID
  expect(requestedIds.length).toBeGreaterThan(0)
  expect(requestedIds.length).toBeLessThanOrEqual(60)

  resolveSlowStream?.()
})

it('Reveal 流式补全 pending 卡片并支持离线分片失败后的就地重试', async () => {
  let attempt = 0
  let finishFirstChunk: (() => void) | undefined
  const directory: CatalogDirectory = {
    entries: sampleIndex,
    albums: sampleAlbums,
    source: 'shards',
    shardCount: 2,
    initial: [],
    peek: () => undefined,
    resolve: vi.fn(async () => []),
    resolveStream: vi.fn(async (ids, onChunk) => {
      attempt++
      if (attempt === 1) {
        onChunk([sampleRecords[0]])
        await new Promise<void>((r) => {
          finishFirstChunk = r
        })
        return { failed: [ids[1]] }
      }
      onChunk([sampleRecords[0], sampleRecords[1]])
      return { failed: [] }
    }),
  }

  update({
    directory,
    batch: [
      { entry: sampleIndex[0], rarity: 'SR' },
      { entry: sampleIndex[1], rarity: 'SSR' },
    ],
    openedAll: false,
    quantity: 1,
    owned: [
      { recordingId: 'r0', collectedAt: 1, favorite: false, rarity: 'SR' },
      { recordingId: 'r1', collectedAt: 2, favorite: false, rarity: 'SSR' },
    ],
    melodies: [],
    busy: false,
    sound: false,
  })

  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    act(() => {
      root.render(
        <Reveal
          overlayOpen={false}
          inRoom={false}
          home={vi.fn()}
          listen={vi.fn()}
          listenMelody={vi.fn()}
          library={vi.fn()}
        />,
      )
    })

    // 全部翻开，第 2 张尚未水合时展示轻量占位卡
    act(() => {
      host.querySelector<HTMLButtonElement>('.flip-all')!.click()
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(host.textContent).toContain(sampleRecords[0].title)
    expect(host.querySelector('.is-hydrating')).toBeTruthy()

    // 首次流式返回 1 张失败 -> 显示重试条，不丢失已落库卡片
    await act(async () => {
      finishFirstChunk?.()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(host.querySelector('.reveal-retry')?.textContent).toContain('1 张')

    // 点击重试按钮后补全第 2 张卡并消除提示条
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.reveal-retry button')!.click()
      await new Promise((r) => setTimeout(r, 30))
    })
    expect(host.querySelector('.reveal-retry')).toBeNull()
    expect(host.querySelector('.is-hydrating')).toBeNull()
    expect(host.textContent).toContain(sampleRecords[1].title)
  } finally {
    act(() => root.unmount())
    host.remove()
    update({ directory: null, batch: [] })
  }
})

it('loadDirectoryFast 命中 Cache Storage 秒返并在后台静默核验触发 onUpdate', async () => {
  vi.stubEnv('VITE_ROSTER_URL', '')
  vi.stubGlobal('Worker', undefined)
  vi.stubGlobal('crypto', { subtle: { digest: vi.fn() } })

  const makeIndexJson = (latest: string[]) => ({
    schemaVersion: 2,
    latest,
    entries: [
      {
        recordingId: 'r0',
        songId: 's0',
        artist: '歌手 0',
        year: 2024,
        genre: '流行',
        region: '华语',
        themes: ['mandarin'],
      },
    ],
    albums: [],
    shards: [{ hash: 'a'.repeat(64), count: 1 }],
  })

  const cacheStore = new Map<string, Response>()
  const indexUrl = import.meta.env.BASE_URL + 'catalog.index.json'
  const cachedPayload = new TextEncoder().encode(JSON.stringify(makeIndexJson([])))
  cacheStore.set(indexUrl, new Response(cachedPayload))

  vi.stubGlobal('caches', {
    open: vi.fn(async () => ({
      match: async (url: string) => cacheStore.get(url)?.clone(),
      put: async (url: string, res: Response) => {
        cacheStore.set(url, res)
      },
    })),
  })

  let resolveNetwork: ((res: Response) => void) | undefined
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveNetwork = resolve
        }),
    ),
  )

  const onUpdate = vi.fn()
  const dir = await loadDirectoryFast(new AbortController().signal, onUpdate)
  // 0ms 网络等待：网络尚未返回时已从缓存秒读
  expect(dir.source).toBe('cache')
  expect(dir.entries).toHaveLength(1)
  expect(onUpdate).not.toHaveBeenCalled()

  // 后台网络返回带 latest 更新的新索引 -> 静默触发 onUpdate
  resolveNetwork?.(Response.json(makeIndexJson(['r0'])))
  await new Promise((r) => setTimeout(r, 30))
  expect(onUpdate).toHaveBeenCalledTimes(1)
  expect(onUpdate.mock.calls[0][0].latest?.has('r0')).toBe(true)
})

it('DetailOverlay 一镜到底 3D 翻面完整闭环：隐藏原卡 -> 翻面展开 -> 落地展平 -> 翻回原卡并恢复显示', () => {
  vi.useFakeTimers()
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockReturnValue({ matches: false }),
  )

  const host = document.createElement('div')
  document.body.append(host)
  const sourceBtn = document.createElement('button')
  const sourceCard = document.createElement('div')
  sourceCard.className = 'music-card'
  sourceCard.getBoundingClientRect = () => new DOMRect(40, 120, 160, 229)
  sourceBtn.append(sourceCard)
  document.body.append(sourceBtn)

  // 验证全局捕获/消费一次性来源坐标
  captureDetailOrigin(sourceBtn)
  const captured = consumeCapturedOrigin()
  expect(captured?.isCard).toBe(true)
  expect(captured?.element).toBe(sourceCard)
  expect(consumeCapturedOrigin()).toBeNull()

  const origin = originFromElement(sourceBtn)!
  const root = createRoot(host)
  const hero = <Card record={sampleRecords[0]} rarity="UR" />

  // 模拟 stage 尺寸
  const protoRect = HTMLElement.prototype.getBoundingClientRect
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this === sourceCard) return new DOMRect(40, 120, 160, 229)
    if (this.classList.contains('detail-flip-stage')) return new DOMRect(200, 80, 620, 520)
    return protoRect.call(this)
  })

  try {
    act(() => {
      root.render(
        <DetailOverlay open={true} title="卡片详情" origin={origin} heroFront={hero} close={vi.fn()}>
          <div>详情内容</div>
        </DetailOverlay>,
      )
    })

    const overlay = () => host.querySelector('.detail-overlay')!
    expect(overlay().classList.contains('is-hero-flip')).toBe(true)
    expect(overlay().getAttribute('data-state')).toBe('entering')
    expect(overlay().getAttribute('data-origin')).toBe('card')
    expect(sourceCard.dataset.heroSource).toBe('hidden')
    expect(host.querySelector('.detail-hero-front')).toBeTruthy()

    // 两帧后进入 flipping-in 3D 翻面过渡
    act(() => {
      vi.advanceTimersByTime(40)
    })
    expect(overlay().getAttribute('data-state')).toBe('flipping-in')

    // 460ms 落地展平：移除 3D 卡面并保持扁平清晰态
    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(overlay().getAttribute('data-state')).toBe('open')
    expect(host.querySelector('.detail-hero-front')).toBeNull()

    // 关闭时先进入 closing-prep 挂载原卡面，下一帧原路 3D 翻回，380ms 后卸载并恢复原卡可见
    act(() => {
      root.render(
        <DetailOverlay open={false} title="卡片详情" origin={origin} heroFront={hero} close={vi.fn()}>
          <div>详情内容</div>
        </DetailOverlay>,
      )
    })
    expect(overlay().getAttribute('data-state')).toBe('closing-prep')
    expect(host.querySelector('.detail-hero-front')).toBeTruthy()

    act(() => {
      vi.advanceTimersByTime(40)
    })
    expect(overlay().getAttribute('data-state')).toBe('closing')

    act(() => {
      vi.advanceTimersByTime(400)
    })
    expect(host.querySelector('.detail-overlay')).toBeNull()
    expect(sourceCard.dataset.heroSource).toBeUndefined()
  } finally {
    act(() => root.unmount())
    host.remove()
    sourceBtn.remove()
  }
})

it('DetailOverlay 在存在滚动条占位（overlay 宽小于 window.innerWidth）时以 overlay 真实中心对齐，无横向偏移', () => {
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }))
  // 模拟 Windows 1920px 窗口 + 17px 经典滚动条：window.innerWidth = 1920，但 overlay 实际宽 = 1903
  vi.stubGlobal('innerWidth', 1920)
  vi.stubGlobal('innerHeight', 1080)

  const host = document.createElement('div')
  document.body.append(host)
  const sourceCard = document.createElement('div')
  sourceCard.className = 'music-card'
  sourceCard.dataset.inspecting = ''
  document.body.append(sourceCard)

  const protoRect = HTMLElement.prototype.getBoundingClientRect
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this === sourceCard) return new DOMRect(340, 380, 126, 180.26)
    if (this.classList.contains('detail-overlay')) return new DOMRect(0, 0, 1903, 1080)
    if (this.classList.contains('detail-flip-stage')) return new DOMRect(621.5, 300, 660, 480)
    return protoRect.call(this)
  })
  const origOffsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')
  const origOffsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get() {
      return (this as HTMLElement).classList.contains('detail-flip-stage') ? 660 : 0
    },
  })
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get() {
      return (this as HTMLElement).classList.contains('detail-flip-stage') ? 480 : 0
    },
  })

  const origin = originFromElement(sourceCard)!
  const root = createRoot(host)
  const hero = <Card record={sampleRecords[0]} rarity="SSR" />
  try {
    act(() => {
      root.render(
        <DetailOverlay open={true} title="卡片详情" origin={origin} heroFront={hero} close={vi.fn()}>
          <div>详情内容</div>
        </DetailOverlay>,
      )
    })
    const overlay = host.querySelector<HTMLElement>('.detail-overlay')!
    // 正确中心为 overlayWidth/2 = 951.5（而非 window.innerWidth/2 = 960），卡中心为 340 + 63 = 403 -> dx = -548.5px
    expect(overlay.style.getPropertyValue('--flip-x')).toBe('-548.5px')
    // 隐藏原卡时同步清除悬停倾斜状态，避免返回坐标受 3D 倾斜影响
    expect(sourceCard.hasAttribute('data-inspecting')).toBe(false)
  } finally {
    act(() => root.unmount())
    host.remove()
    sourceCard.remove()
    if (origOffsetWidth) Object.defineProperty(HTMLElement.prototype, 'offsetWidth', origOffsetWidth)
    if (origOffsetHeight) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', origOffsetHeight)
  }
})

it('catalogIndex 惰性索引与 galleryIndex searchText NFKC 快速路径语义完全等价', () => {
  const meta = getCatalogMeta(sampleIndex)
  expect(meta.songCount).toBe(countUniqueSongs(sampleIndex))
  expect(meta.bySongId().get('s0')).toHaveLength(2)
  expect(meta.artistGroups().list).toHaveLength(10)
  expect(meta.positionById.get('r42')).toBe(42)

  for (const sample of [
    'Hello World 2024',
    '周杰伦 · 晴天',
    'ＡＢＣ１２３',
    'Don’t Stop',
    'ｶﾀｶﾅ ﾃｽﾄ',
    'Cafe\u0301',
  ]) {
    const expected = sample.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'")
    expect(searchText(sample)).toBe(expected)
  }
})

it('Pack3D 移除悬空固定斜线，3D 投影坐标严格随卡包上下悬浮与开包抬升实时联动', () => {
  const proj = mat4Perspective((34 * Math.PI) / 180, 420 / 580, 0.1, 20)
  const lowModel = mat4Model(0, -0.042, -3.55, 0, 0, 0, 1)
  const highModel = mat4Model(0, 0.042, -3.55, 0, 0, 0, 1)

  const lowSeam = projectLocalPoint(0, PACK_SEAM_Y, 0.03, proj, lowModel)
  const highSeam = projectLocalPoint(0, PACK_SEAM_Y, 0.03, proj, highModel)
  // 卡包上浮时，投影后的顶部撕封 NDC Y 同步上移，不再固定死在单一高度
  expect(highSeam.ndcY).toBeGreaterThan(lowSeam.ndcY)

  const midOpen = computeOpenBodyPose(0.59, 1)
  expect(midOpen.liftY).toBeGreaterThan(0.14)
  const liftedCenter = projectLocalPoint(0, midOpen.liftY, 0.04 + midOpen.liftZ, proj, lowModel)
  const restCenter = projectLocalPoint(0, 0, 0.04, proj, lowModel)
  expect(liftedCenter.ndcY).toBeGreaterThan(restCenter.ndcY)

  // Pack3D 不再渲染脱离 3D 网格的悬空 DOM 斜线 .pack3d-seal-cue
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    act(() => {
      root.render(
        <Pack3D
          spec={{ key: 'basic', label: '基础包', hue: 0, tint: '#c5a8ff', size: 1 }}
          busy={false}
          disabled={false}
          ariaLabel="打开基础包"
          onOpen={vi.fn()}
        />,
      )
    })
    expect(host.querySelector('.pack3d-seal-cue')).toBeNull()
  } finally {
    act(() => root.unmount())
    host.remove()
  }
})
