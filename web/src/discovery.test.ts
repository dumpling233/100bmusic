import 'fake-indexeddb/auto'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newGame, shelfPacks, shelfSlot } from './game'
import type { Album, Recording } from './library'

const tracks: Recording[] = Array.from({ length: 12 }, (_, index) => ({
  songId: 's' + index,
  recordingId: 'r' + index,
  title: '曲目 ' + index,
  artist: '测试',
  album: '测试专辑',
  version: '录音室版',
  track: index + 1,
  year: 2020,
  themes: [index < 4 ? 'asia' : 'global'],
}))
const album: Album = {
  albumId: 'test',
  title: '测试专辑',
  artist: '测试',
  year: 2020,
  trackCount: 4,
  recordingIds: tracks.slice(0, 4).map((track) => track.recordingId),
}
const high = () => 0.9999999
const low = () => 0

describe('新卡包与旧存档', () => {
  const original = Dexie.dependencies.indexedDB
  let store: typeof import('./library')

  async function connect() {
    vi.resetModules()
    return import('./library')
  }

  beforeEach(async () => {
    Dexie.dependencies.indexedDB = new IDBFactory()
    store = await connect()
  })

  afterEach(() => {
    Dexie.dependencies.indexedDB = original
  })

  it('从版本 2 升级保留原有收藏和专辑权益，数量奖杯只补发一次', async () => {
    const db = new Dexie('100b-music')
    db.version(1).stores({ owned: 'recordingId, collectedAt' })
    db.version(2).stores({ albumRewards: 'albumId' })
    const rows = tracks.slice(0, 10).map(({ recordingId }, i) => ({
      recordingId,
      collectedAt: i + 1,
      favorite: i === 0,
    }))
    const reward = { albumId: album.albumId, unlockedAt: 1, claimedAt: 4, claimedRecordingId: 'r3' }
    await db.table('owned').bulkAdd(rows)
    await db.table('albumRewards').add(reward)
    db.close()
    await store.syncRewards([album], tracks)
    expect(await store.loadLibrary()).toEqual(rows.reverse())
    expect(await store.loadRewards()).toEqual([reward])
    const game = await store.loadGame()
    expect(game).toMatchObject({ opened: 0, counts: newGame().counts, trophies: ['a-side'] })
    const reopened = await connect()
    await reopened.syncRewards([album], tracks)
    expect(await reopened.loadGame()).toEqual(game)
  })

  it('主题只发指定录音，集齐后不耗包也不增加经验；同一事务解锁专辑自选', async () => {
    const { batch: first } = await store.drawPacks(tracks, [album], 'asia', 'theme', 1, low)
    expect(first).toHaveLength(3)
    expect(first.every((c) => 'record' in c && c.record.themes.includes('asia'))).toBe(true)
    expect(await store.loadRewards()).toHaveLength(1)
    expect((await store.loadLibrary()).every((row) => row.rarity === 'N')).toBe(true)
    expect((await store.drawPacks(tracks, [album], 'asia', 'theme', 1, low)).batch).toHaveLength(1)
    const saved = await store.loadGame()
    expect(saved).toMatchObject({
      opened: 2, openedByPack: { ...newGame().openedByPack, theme: 2 }, melodyCount: 0, stock: newGame().stock,
    })
    expect((await store.drawPacks(tracks, [album], 'asia', 'theme', 1)).batch).toEqual([])
    expect(await store.loadGame()).toEqual(saved)
  })

  it('专辑自选获得的录音也能点亮数量奖杯，不补发稀有度', async () => {
    await store.collect(tracks.slice(1, 10), 'all', 9, [album])
    await expect(store.redeemAlbum([album], album.albumId, 'r0', tracks)).resolves.toEqual(['a-side'])
    expect(await store.loadGame()).toMatchObject({ opened: 0, trophies: ['a-side'] })
    expect((await store.loadLibrary()).find((entry) => entry.recordingId === 'r0')?.rarity).toBeUndefined()
  })

  it('连开逐包更新等级与奖杯，真实录音耗尽后按原稀有度继续发独立旋律', async () => {
    const { batch: cards } = await store.drawPacks(tracks.slice(0, 2), [], 'global', 'basic', 10, high)
    expect(cards).toHaveLength(10)
    expect(cards[0]).toMatchObject({ melody: { id: 1 }, rarity: 'N' })
    expect(cards.slice(1, 3).every((card) => 'record' in card)).toBe(true)
    expect(cards[3]).toMatchObject({ melody: { id: 2, rarity: 'SEC' }, rarity: 'SEC' })
    const game = await store.loadGame()
    expect(game).toMatchObject({ opened: 10, counts: { N: 1, SEC: 9 }, melodyCount: 8, stock: { basic: 0 } })
    expect(game.trophies).toEqual(expect.arrayContaining(['warmup', 'ten']))
    expect(await store.loadLibrary()).toHaveLength(2)
    const tunes = await store.loadMelodies()
    expect(tunes).toHaveLength(8)
    expect(new Set(tunes.map((t) => t.seed)).size).toBe(8)
    expect(tunes[0].id).toBe(8)
    await store.toggleMelody(8)
    const reopened = await connect()
    expect((await reopened.loadMelodies())[0]).toMatchObject({ ...tunes[0], favorite: true })
    expect(await reopened.loadGame()).toEqual(game)
    await expect(store.toggleMelody(9)).rejects.toThrow(/未找到/)
  })

  it('旧库全收集后仍可使用里程碑卡包，主题包保持完成状态', async () => {
    await store.collect(tracks, 'all', tracks.length, [album])
    await store.syncRewards([album], tracks)
    expect((await store.drawPacks(tracks, [album], 'all', 'theme', 1)).batch).toEqual([])
    await store.drawPacks(tracks, [album], 'all', 'basic', 10, high)
    const before = await store.loadGame()
    expect(before.stock.gold).toBeGreaterThan(0)
    const {
      batch: [card],
    } = await store.drawPacks(tracks, [album], 'all', 'gold', 1, low)
    expect(card).toMatchObject({ melody: { id: 11, rarity: 'SSR' }, rarity: 'SSR' })
    const after = await store.loadGame()
    expect(after.stock.gold).toBe(before.stock.gold - 1)
    expect(await store.loadLibrary()).toHaveLength(tracks.length)
    expect(await store.loadMelodies()).toHaveLength(11)
  })

  it('库存不足与无效数量均不写入，不能两次使用最后一组卡包', async () => {
    for (const count of [-1, 0, 0.5, 11, NaN]) {
      await expect(store.drawPacks(tracks, [], 'all', 'basic', count)).rejects.toThrow(/数量/)
    }
    await expect(store.drawPacks(tracks, [], 'all', 'theme', 2)).rejects.toThrow(/数量/)
    await expect(store.drawPacks(tracks, [], 'all', 'gold', 1)).rejects.toThrow(/库存/)
    expect(await store.loadGame()).toEqual(newGame())
    const second = await connect()
    const attempts = await Promise.allSettled([
      store.drawPacks(tracks, [], 'all', 'basic', 10, low),
      second.drawPacks(tracks, [], 'all', 'basic', 10, low),
    ])
    expect(attempts.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(await store.loadGame()).toMatchObject({ opened: 10, stock: { basic: 0 } })
    expect((await store.loadMelodies()).length + (await store.loadLibrary()).length).toBe(10)
  })

  it('两个标签页同时连开时，结算单仅包含本次获得的经验、等级和奖杯', async () => {
    const second = await connect()
    const results = await Promise.all([
      store.drawPacks(tracks, [], 'all', 'basic', 5, low),
      second.drawPacks(tracks, [], 'all', 'basic', 5, low),
    ])
    expect(results.map((r) => r.receipt)).toEqual(
      expect.arrayContaining([
        { xp: 6, level: 1, levelUps: 0, trophies: ['warmup'], achievements: ['灵感初现'] },
        { xp: 8, level: 2, levelUps: 1, trophies: ['ten'], achievements: [] },
      ]),
    )
  })

  it('两个连接开不同类型的包时真实录音全局去重', async () => {
    const second = await connect()
    await store.drawPacks(tracks, [], 'all', 'basic', 1, low)
    const cards = (
      await Promise.all([
        store.drawPacks(tracks, [], 'asia', 'theme', 1, high),
        second.drawPacks(tracks, [], 'all', 'basic', 9, high),
      ])
    ).flatMap((result) => result.batch)
    const real = cards.flatMap((card) => ('record' in card ? [card.record.recordingId] : []))
    expect(new Set(real).size).toBe(real.length)
    expect(await store.loadLibrary()).toHaveLength(real.length)
  })

  it('最后一次写入失败则同时回滚录音、旋律、专辑权益和库存', async () => {
    const write = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
      throw new DOMException('空间不足', 'QuotaExceededError')
    })
    try {
      await expect(store.drawPacks(tracks.slice(0, 4), [album], 'all', 'basic', 5, high)).rejects.toThrow(
        /未能保存/,
      )
    } finally {
      write.mockRestore()
    }
    expect(await store.loadGame()).toEqual(newGame())
    expect(await store.loadRewards()).toEqual([])
    expect(await store.loadMelodies()).toEqual([])
    expect(await store.loadLibrary()).toEqual([])
    expect((await store.drawPacks(tracks, [], 'all', 'basic', 1)).batch).toHaveLength(1)
  })

  it('免费补给的五分钟间隔跨标签页生效', async () => {
    const second = await connect()
    const attempts = await Promise.allSettled([store.claimSupply(0), second.claimSupply(0)])
    expect(attempts.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    await expect(store.claimSupply(299999)).rejects.toThrow(/尚未/)
    await second.claimSupply(300000)
    expect(await store.loadGame()).toMatchObject({ supplyAt: 600000, stock: { basic: 20 } })
  })

  it('每个升级宝箱只可开启一次', async () => {
    await expect(store.claimChest()).rejects.toThrow(/暂无/)
    await store.drawPacks(tracks, [], 'all', 'basic', 10, low)
    const before = await store.loadGame()
    expect(before.chests).toBe(1)
    const second = await connect()
    const results = await Promise.allSettled([store.claimChest(), second.claimChest()])
    const claims = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
    expect(claims).toHaveLength(1)
    const after = await store.loadGame()
    expect(after.chests).toBe(0)
    expect(after.stock[claims[0]]).toBe(before.stock[claims[0]] + 1)
  })

  it('货架按时段、位置和等级检查，换期可再领，旧页面不能重复操作', async () => {
    const now = 1_800_000
    const slot = shelfSlot(now)
    await expect(store.claimShelf(slot, 0, now)).rejects.toThrow(/2 级/)
    await store.drawPacks(tracks, [], 'all', 'basic', 10, low)
    const second = await connect()
    const results = await Promise.allSettled([
      store.claimShelf(slot, 0, now),
      second.claimShelf(slot, 0, now),
    ])
    const claims = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
    expect(claims).toEqual([shelfPacks(slot)[0]])
    await expect(store.claimShelf(slot, 6, now)).rejects.toThrow(/位置/)
    await expect(store.claimShelf(slot, 0, now + 900000)).rejects.toThrow(/更新/)
    await store.claimShelf(slot + 1, 0, now + 900000)
    await expect(store.claimShelf(slot, 1, now)).rejects.toThrow(/更新/)
    expect(await store.loadGame()).toMatchObject({ shelfTaken: [0], shelfSlot: slot + 1 })
  })
})
