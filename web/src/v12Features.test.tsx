// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import Dexie from 'dexie'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseBackupFile, serializeBackup } from './backup'
import { GOLD_SUPPLY_COOLDOWN_MS, GOLD_SUPPLY_LEVEL, newGame, rarities } from './game'
import type { Recording } from './library'
import { GameNav } from './Navigation'
import { SupplyMarket } from './PlayerPanel'
import { update } from './session'

const tieredCatalog: Recording[] = rarities.map((tier, idx) => ({
  songId: 'song-' + tier,
  recordingId: 'rec-' + tier,
  title: '曲目-' + tier,
  artist: '测试艺人',
  album: '测试专辑',
  year: 2024,
  track: idx + 1,
  version: '录音室版',
  themes: ['asia'],
  genre: '流行',
  region: '日本',
  popularity: 50 + idx * 15,
  tier,
}))

describe('V0.12 热度评级抽卡、黄金补给与卡包回收兑换', () => {
  const originalIdb = Dexie.dependencies.indexedDB
  let store: typeof import('./library')

  beforeEach(async () => {
    Dexie.dependencies.indexedDB = new IDBFactory()
    vi.resetModules()
    store = await import('./library')
  })

  afterEach(() => {
    Dexie.dependencies.indexedDB = originalIdb
    vi.restoreAllMocks()
  })

  it('抽卡按热度评级精准匹配歌曲档位，同档耗尽后就近回退', async () => {
    // 1) 在录音专题中抽到 N -> 命中 tier === 'N' 的真实录音
    const first = await store.drawPacks(tieredCatalog, [], 'asia', 'theme', 1, () => 0)
    expect(first.batch[0]).toMatchObject({ rarity: 'N', record: { recordingId: 'rec-N', tier: 'N' } })

    // 2) 用高随机值在基础包中抽到 SEC -> 精准命中 tier === 'SEC' 的真实录音
    const secDraw = await store.drawPacks(tieredCatalog, [], 'all', 'basic', 1, () => 0.9999999)
    expect(secDraw.batch[0]).toMatchObject({ rarity: 'SEC', record: { recordingId: 'rec-SEC', tier: 'SEC' } })

    // 3) 再次抽到 SEC（rec-SEC 已收集）-> 就近回退到 SSP
    const fallbackDraw = await store.drawPacks(tieredCatalog, [], 'all', 'basic', 1, () => 0.9999999)
    expect(fallbackDraw.batch[0]).toMatchObject({ rarity: 'SEC', record: { recordingId: 'rec-SSP', tier: 'SSP' } })
  })

  it('10 级解锁每小时黄金包免费补给，未满 10 级与冷却期内拒绝领取', async () => {
    const now = 10_000_000
    await expect(store.claimGoldSupply(now)).rejects.toThrow(/10 级/)
    // 升至 10 级（需要 90 XP）
    const db = new Dexie('100b-music')
    db.version(5).stores({ game: '' })
    await db.table('game').put({ ...newGame(), xp: (GOLD_SUPPLY_LEVEL - 1) * 10 }, 'local')
    db.close()

    await store.claimGoldSupply(now)
    const after = await store.loadGame()
    expect(after.stock.gold).toBe(1)
    expect(after.goldSupplyAt).toBe(now + GOLD_SUPPLY_COOLDOWN_MS)
    await expect(store.claimGoldSupply(now + 1000)).rejects.toThrow(/冷却/)
    await store.claimGoldSupply(now + GOLD_SUPPLY_COOLDOWN_MS)
    expect((await store.loadGame()).stock.gold).toBe(2)
  })

  it('支持单种卡包回收、兑换券兑换以及一键全部置换为日音专场包', async () => {
    // 初始持有 basic: 10 (价值 10 券)
    const rec = await store.recyclePacks({ basic: 4 })
    expect(rec).toEqual({ recycled: 4, gainedTickets: 4 })
    expect(await store.loadGame()).toMatchObject({ tickets: 4, stock: { basic: 6 } })

    // 用 4 券兑换 1 包日音专场包
    const bought = await store.exchangePacks('jpop', 1)
    expect(bought).toEqual({ spentTickets: 4, received: 1 })
    expect(await store.loadGame()).toMatchObject({ tickets: 0, stock: { basic: 6, jpop: 1 } })

    // 一键将剩余 6 包基础包（6 券）全部置换为日音专场包（4 券/包）-> +1 包，余 2 券，原有 1 包日音保留！
    const converted = await store.convertAllPacksTo('jpop')
    expect(converted).toEqual({
      recycledPacks: 6,
      gainedTickets: 6,
      received: 1,
      spentTickets: 4,
      remainingTickets: 2,
    })
    expect(await store.loadGame()).toMatchObject({
      tickets: 2,
      stock: { basic: 0, jpop: 2 },
    })

    // 剩余 2 券不足以再换 1 包（4 券），拒绝并保持原子性
    await expect(store.convertAllPacksTo('jpop')).rejects.toThrow(/不足兑换/)
    expect(await store.loadGame()).toMatchObject({ tickets: 2, stock: { jpop: 2 } })
  })

  it('兼容旧版 5 档稀有度存档备份并自动补全 9 档与兑换券字段', () => {
    const base = {
      game: newGame(),
      owned: [],
      rewards: [],
      melodies: [],
      wishes: [],
      history: [],
      playlists: [],
    }
    const raw = JSON.parse(serializeBackup(base))
    // 模拟 V0.11 旧版 5 档 counts 与缺失 goldSupplyAt/tickets 字段
    raw.snapshot.game.counts = { N: 3, R: 2, SR: 1, SSR: 0, UR: 0 }
    delete raw.snapshot.game.goldSupplyAt
    delete raw.snapshot.game.tickets
    const parsed = parseBackupFile(JSON.stringify(raw), tieredCatalog, [])
    expect(parsed.snapshot.game.counts).toEqual({
      N: 3,
      UC: 0,
      R: 2,
      SR: 1,
      SSR: 0,
      UR: 0,
      SP: 0,
      SSP: 0,
      SEC: 0,
    })
    expect(parsed.snapshot.game.goldSupplyAt).toBe(0)
    expect(parsed.snapshot.game.tickets).toBe(0)
  })
})

describe('V0.12 市场徽标与卡包兑换界面', () => {
  let host: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  })

  it('底部导航在市场有可领补给时显示红点数字徽标', () => {
    act(() => root.render(<GameNav page="packs" go={vi.fn()} busy={false} reward={false} marketCount={7} />))
    expect(host.querySelector('.nav-badge')?.textContent).toBe('7')
    act(() => root.render(<GameNav page="packs" go={vi.fn()} busy={false} reward={false} marketCount={0} />))
    expect(host.querySelector('.nav-badge')).toBeNull()
  })

  it('市场支持切换到卡包兑换页并实时计算一键置换日音专场包数量', () => {
    const game = newGame()
    game.stock.basic = 10 // 10 券
    game.stock.rare = 2 // 6 券 -> 合计 16 券 = 4 包日音专场包
    update({ game, pack: 'basic', busy: false })
    act(() => root.render(<SupplyMarket close={vi.fn()} />))

    const exchangeTab = Array.from(host.querySelectorAll<HTMLButtonElement>('.market-tabs button')).find((b) =>
      b.textContent?.includes('卡包兑换'),
    )!
    act(() => exchangeTab.click())
    expect(host.textContent).toContain('一键全部置换')
    expect(host.textContent).toContain('可换得 日音专场包 ×4')
    expect(host.querySelector<HTMLButtonElement>('.convert-all-btn')?.disabled).toBe(false)
  })
})
