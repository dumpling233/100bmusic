// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import Dexie from 'dexie'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { serializeBackup } from './backup'
import { Collection } from './Collection'
import { indexGallery, orderGallery, sortGallery } from './galleryIndex'
import { GOLD_SUPPLY_COOLDOWN_MS, newGame, shelfPacks, shelfSlot, type StockPack } from './game'
import * as library from './library'
import type { Owned, Recording } from './library'
import { SupplyMarket, TrophyPage } from './PlayerPanel'
import { update, useSession } from './session'
import { chime } from './sound'
import { trophyProgress } from './trophies'

const originalIDB = Dexie.dependencies.indexedDB

const sampleTracks: Recording[] = [
  {
    songId: 's1',
    recordingId: 'r1',
    title: '老歌经典',
    album: 'A',
    version: '录音室版',
    track: 1,
    artist: '甲',
    year: 1995,
    themes: ['mandarin'],
    popularity: 88,
    tier: 'R',
  },
  {
    songId: 's2',
    recordingId: 'r2',
    title: '殿堂金曲',
    album: 'B',
    version: '录音室版',
    track: 1,
    artist: '乙',
    year: 2024,
    themes: ['mandarin'],
    popularity: 198,
    tier: 'SEC',
  },
  {
    songId: 's3',
    recordingId: 'r3',
    title: '热门新作',
    album: 'C',
    version: '录音室版',
    track: 1,
    artist: '丙',
    year: 2012,
    themes: ['mandarin'],
    popularity: 165,
    tier: 'UR',
  },
]

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  Dexie.dependencies.indexedDB = originalIDB
  update(useSession.getInitialState())
})

it('claimAllMarket 按等级原子领取全部可用补给与货架，并发调用绝不重复发包', async () => {
  Dexie.dependencies.indexedDB = new IDBFactory()
  vi.resetModules()
  const lib = await import('./library')

  const now = 5 * 900_000 + 12_000
  // 1 级仅可领基础包 ×5
  const lv1 = await lib.claimAllMarket(now)
  expect(lv1.claimedItems).toBe(1)
  expect(lv1.totalPacks).toBe(5)
  expect(lv1.packs).toEqual({ basic: 5 })
  await expect(lib.claimAllMarket(now + 1000)).rejects.toThrow('当前没有可领取')

  // 升至 10 级并重置冷却 -> 一次性领取基础 ×5 + 黄金 ×1 + 6 格货架 = 12 包 / 8 项
  const snap = await lib.loadProfile()
  snap.game.xp = 100
  snap.game.supplyAt = 0
  snap.game.goldSupplyAt = 0
  snap.game.shelfSlot = 0
  snap.game.shelfTaken = []
  await lib.restoreBackup(serializeBackup(snap), 'overwrite', sampleTracks, [])

  const [a, b] = await Promise.allSettled([lib.claimAllMarket(now), lib.claimAllMarket(now)])
  const fulfilled = [a, b].filter((r) => r.status === 'fulfilled')
  const rejected = [a, b].filter((r) => r.status === 'rejected')
  expect(fulfilled).toHaveLength(1)
  expect(rejected).toHaveLength(1)
  if (fulfilled[0].status === 'fulfilled') {
    expect(fulfilled[0].value.claimedItems).toBe(8)
    expect(fulfilled[0].value.totalPacks).toBe(12)
    expect(fulfilled[0].value.packs.basic).toBeGreaterThanOrEqual(5)
    expect(fulfilled[0].value.packs.gold).toBeGreaterThanOrEqual(1)
  }

  const after = await lib.loadGame()
  expect(after.shelfSlot).toBe(shelfSlot(now))
  expect(after.shelfTaken).toEqual([0, 1, 2, 3, 4, 5])
  expect(after.supplyAt).toBe(now + 5 * 60_000)
  expect(after.goldSupplyAt).toBe(now + GOLD_SUPPLY_COOLDOWN_MS)
})

it('市场可领至少两项时显示一键全领，到账后仅更新库存、冷却和货架状态', async () => {
  vi.useFakeTimers()
  const slot = 3
  const now = slot * 900_000
  vi.setSystemTime(now)

  const expectedShelf = shelfPacks(slot)
  const claimedPacks: Partial<Record<StockPack, number>> = { basic: 5, gold: 1 }
  for (const p of expectedShelf) claimedPacks[p] = (claimedPacks[p] ?? 0) + 1

  const spy = vi.spyOn(library, 'claimAllMarket').mockImplementation(async () => {
    const { game } = useSession.getState()
    const nextStock = { ...game.stock }
    for (const [k, v] of Object.entries(claimedPacks)) {
      nextStock[k as StockPack] += v!
    }
    update({
      game: {
        ...game,
        supplyAt: now + 300_000,
        goldSupplyAt: now + GOLD_SUPPLY_COOLDOWN_MS,
        shelfSlot: slot,
        shelfTaken: [0, 1, 2, 3, 4, 5],
        stock: nextStock,
      },
    })
    return { packs: claimedPacks, totalPacks: 12, claimedItems: 8 }
  })

  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  update({ game: { ...newGame(), xp: 100 }, sound: false })
  try {
    act(() => root.render(<SupplyMarket close={vi.fn()} />))
    const btn = host.querySelector<HTMLButtonElement>('.market-claim-all-btn')!
    expect(btn).toBeTruthy()
    expect(btn.getAttribute('aria-label')).toBe('一键领取全部 8 项免费补给')

    await act(async () => {
      btn.click()
    })
    expect(spy).toHaveBeenCalledOnce()
    expect(host.querySelector('.market-claim-all-btn')).toBeNull()
    expect(host.textContent).toContain('已领 6/6')
    expect(host.querySelector('.supply-toolbar [aria-live]')?.textContent).toContain('我的卡包 · 22')
    expect(host.querySelector('.supply-receipt')).toBeNull()
    expect(host.querySelector('.gold-supply button')?.textContent).toContain('60:00')
  } finally {
    act(() => root.unmount())
    host.remove()
  }
})

it('sortGallery 与 Collection 多维排序支持稀有度、热度与年份升降序，默认零拷贝保持原序', () => {
  const owned = new Map<string, Owned>([
    ['r1', { recordingId: 'r1', collectedAt: 500, favorite: false, rarity: 'R' }],
  ])
  const ordered = orderGallery(indexGallery(sampleTracks), owned)
  expect(sortGallery(ordered.rows, 'default')).toBe(ordered.rows)
  expect(sortGallery(ordered.rows, 'rarity').map((r) => r.record.recordingId)).toEqual(['r2', 'r3', 'r1'])
  expect(sortGallery(ordered.rows, 'popularity').map((r) => r.record.recordingId)).toEqual(['r2', 'r3', 'r1'])
  expect(sortGallery(ordered.rows, 'year-desc').map((r) => r.record.recordingId)).toEqual(['r2', 'r3', 'r1'])
  expect(sortGallery(ordered.rows, 'year-asc').map((r) => r.record.recordingId)).toEqual(['r1', 'r3', 'r2'])

  update({ catalog: sampleTracks })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    act(() =>
      root.render(
        <Collection owned={owned} show={vi.fn()} explore={vi.fn()} melodiesMode={false} setMode={vi.fn()} />,
      ),
    )
    const firstLabel = () => host.querySelector<HTMLButtonElement>('.catalog-item')!.ariaLabel
    // 默认已收集优先 -> r1（老歌经典）在首位
    expect(firstLabel()).toContain('老歌经典')

    const sortSelect = host.querySelector<HTMLSelectElement>('select[aria-label="排序方式"]')!
    act(() => {
      sortSelect.value = 'rarity'
      sortSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    // 按稀有度从高到低 -> SEC 的 r2（殿堂金曲）在首位
    expect(firstLabel()).toContain('殿堂金曲')
  } finally {
    act(() => root.unmount())
    host.remove()
  }
})

it('trophyProgress 与 TrophyPage 为未达成多步奖杯展示实时进度条与精准比例', () => {
  const game = newGame()
  game.opened = 14
  game.melodyCount = 7
  game.trophies = ['warmup', 'ten']
  game.counts.N = 5
  game.counts.R = 4
  game.counts.SR = 2

  expect(trophyProgress('radio', game, 32)).toEqual({ current: 14, target: 50, unit: '包' })
  expect(trophyProgress('grand-hall', game, 32)).toEqual({ current: 32, target: 1000, unit: '张' })
  expect(trophyProgress('spectrum', game, 32)).toEqual({ current: 3, target: 9, unit: '档' })

  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  update({
    game,
    catalog: sampleTracks,
    owned: [
      { recordingId: 'r1', collectedAt: 1, favorite: false },
      { recordingId: 'r2', collectedAt: 2, favorite: false },
    ],
  })
  try {
    act(() => root.render(<TrophyPage />))
    expect(host.textContent).toContain('14 / 50 包')
    expect(host.textContent).toContain('2 / 10 张')
    expect(host.textContent).toContain('3 / 9 档')
    // 已达成的奖杯不再渲染未完成进度条
    const wonCards = host.querySelectorAll('.trophy-list .won')
    expect(wonCards).toHaveLength(2)
    for (const card of wonCards) {
      expect(card.querySelector('.trophy-progress-row')).toBeNull()
    }
  } finally {
    act(() => root.unmount())
    host.remove()
  }
})

it('chime 根据卡片稀有度合成不同音阶和弦（普通双音 / SR+ 四音 / UR+ 五音琶音）', () => {
  const created: { type: string; freq: number }[] = []
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running'
      currentTime = 0
      destination = {}
      createOscillator() {
        const node = {
          type: 'sine',
          frequency: { value: 0 },
          connect: () => ({ connect: () => {} }),
          start: () => created.push({ type: node.type, freq: node.frequency.value }),
          stop: () => {},
        }
        return node
      }
      createGain() {
        return {
          gain: {
            setValueAtTime: () => {},
            linearRampToValueAtTime: () => {},
            exponentialRampToValueAtTime: () => {},
          },
          connect: () => {},
        }
      }
    },
  )

  chime('flip', 'R')
  expect(created).toHaveLength(2)
  created.length = 0

  chime('flip', 'SSR')
  expect(created).toHaveLength(4)
  created.length = 0

  chime('flip', 'SEC')
  expect(created).toHaveLength(5)
  expect(created.some((n) => n.type === 'triangle')).toBe(true)
})
