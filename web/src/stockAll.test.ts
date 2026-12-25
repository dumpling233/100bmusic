import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { parseBackupFile, serializeBackup } from './backup'
import type { Game } from './game'
import type { Recording } from './library'
import { HISTORY_LIMIT } from './profile'

const tracks: Recording[] = Array.from({ length: 8 }, (_, i) => ({
  songId: 's' + i,
  recordingId: 'r' + i,
  title: '歌曲 ' + i,
  album: '合辑',
  artist: '艺人',
  version: '录音室版',
  track: i + 1,
  year: 2010,
  themes: ['asia'],
}))
const low = () => 0
const original = Dexie.dependencies.indexedDB
let db: typeof import('./library')
beforeEach(async () => {
  Dexie.dependencies.indexedDB = new IDBFactory()
  vi.resetModules()
  db = await import('./library')
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Dexie.dependencies.indexedDB = original
})

async function inventory(stock: Partial<Game['stock']>, chests = 0, xp = 0) {
  const snapshot = await db.loadProfile()
  Object.assign(snapshot.game.stock, stock)
  snapshot.game.chests = chests
  snapshot.game.xp = xp
  await db.restoreBackup(serializeBackup(snapshot), 'overwrite', tracks, [])
  return snapshot
}

it('一次领取所有宝箱，每箱增加一个包，并发点击只领取一次', async () => {
  await inventory({ mix: 2 }, 5)
  const random = vi.spyOn(Math, 'random')
    .mockReturnValueOnce(0)
    .mockReturnValueOnce(0.35)
    .mockReturnValueOnce(0.5)
    .mockReturnValueOnce(0.92)
    .mockReturnValueOnce(0.96)
  const [a, b] = await Promise.allSettled([db.claimAllChests(), db.claimAllChests()])
  expect(a).toEqual({ status: 'fulfilled', value: ['basic', 'mix', 'rare', 'studio', 'gold'] })
  expect(b.status).toBe('rejected')
  expect(random).toHaveBeenCalledTimes(5)
  expect(await db.loadGame()).toMatchObject({
    chests: 0,
    stock: { basic: 11, mix: 3, rare: 1, studio: 1, gold: 1 },
    opened: 0,
  })
  expect((await db.loadProfile()).history).toEqual([])
})

it('领取宝箱写入失败时保留全部原有宝箱和库存', async () => {
  const before = await inventory({ rare: 3 }, 4)
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
    throw new DOMException('空间不足', 'QuotaExceededError')
  })
  await expect(db.claimAllChests()).rejects.toThrow(/保存/)
  expect(await db.loadProfile()).toEqual(before)
})

it('打开所有包优先选中类型，按包保留各自张数和经验，不消耗发放中的等级奖励', async () => {
  const before = await inventory({ basic: 13, mix: 1, rare: 1, studio: 1, mega: 1, gold: 1 }, 2, 89)
  const result = await db.drawPacks(tracks, [], 'asia', 'studio', 'all', low)
  expect(result).toMatchObject({ label: '全部卡包', quantity: 18 })
  expect(result.batch).toHaveLength(33)
  expect(result.batch[0]).toMatchObject({ rarity: 'SR' })
  expect(result.batch.at(-1)).toMatchObject({ rarity: 'SSR' })
  const saved = await db.loadProfile()
  expect(saved.game).toMatchObject({
    opened: 18,
    openedByPack: { basic: 13, mix: 1, rare: 1, studio: 1, mega: 1, gold: 1, theme: 0 },
    stock: { basic: 0, mix: 0, rare: 0, studio: 0, mega: 0, gold: 1 },
    chests: before.game.chests + result.receipt.levelUps,
  })
  expect(saved.owned).toHaveLength(8)
  expect(saved.melodies).toHaveLength(25)
  expect(saved.history.slice().reverse().map((row) => [row.label, row.quantity, row.cards.length])).toEqual([
    ['录音室包', 1, 1],
    ['基础包', 10, 10],
    ['基础包', 3, 3],
    ['合辑包', 1, 5],
    ['蓝调包', 1, 3],
    ['巡演包', 1, 10],
    ['黄金包', 1, 1],
  ])
  expect(saved.history.reduce((xp, row) => xp + row.xp, 0)).toBe(result.receipt.xp)
  expect(parseBackupFile(serializeBackup(saved), tracks, []).snapshot).toEqual(saved)
})

it('一个操作超过历史条数上限，仍完整保存每一张卡，历史只保留最近的明细', async () => {
  await inventory({ basic: 0, rare: HISTORY_LIMIT + 1 })
  const result = await db.drawPacks([], [], 'all', 'rare', 'all', low)
  const saved = await db.loadProfile()
  expect(saved.game.opened).toBe(HISTORY_LIMIT + 1)
  expect(saved.game.openedByPack.rare).toBe(HISTORY_LIMIT + 1)
  expect(result.receipt.trophies.filter((id) => id === 'pack-rare')).toHaveLength(1)
  expect(saved.melodies).toHaveLength(3 * result.quantity)
  expect(saved.history).toHaveLength(HISTORY_LIMIT)
  expect(saved.history[0].cards[2]).toHaveProperty('seed', saved.melodies[0].seed)
  expect(parseBackupFile(serializeBackup(saved), tracks, []).snapshot).toEqual(saved)
})

it('定向包和曲风在同一包达标，轻索引提交即发奖，恢复、同步或再次开包不重发', async () => {
  const jazz = Array.from({ length: 130 }, (_, i) => ({
    ...tracks[0], songId: 'jazz-' + i, recordingId: 'r' + i, genre: '爵士',
  }))
  const before = await db.loadProfile()
  before.owned = jazz.slice(0, 119).map(({ recordingId }) => ({ recordingId, collectedAt: 1, favorite: false }))
  before.game.opened = before.game.openedByPack.acoustic = 79
  before.game.stock.acoustic = 2
  await db.restoreBackup(serializeBackup(before), 'overwrite', jazz, [])
  const result = await db.drawInstantIndexedPacks(jazz, [], 'all', 'acoustic', 1, low)
  expect(result.receipt.trophies).toEqual(['pack-acoustic', 'genre-jazz'])
  const after = await db.loadProfile()
  expect(after.game.openedByPack.acoustic).toBe(80)
  expect(after.history[0].xp).toBe(result.receipt.xp)
  await db.restoreBackup(serializeBackup(after), 'merge', jazz, [])
  await db.syncRewards([], jazz)
  expect(await db.loadGame()).toEqual(after.game)
  expect((await db.drawPacks(jazz, [], 'all', 'acoustic', 1, low)).receipt.trophies).toEqual([])
})

it('跨多种包的分片预选与整库全开顺序一致，成长和档位等同逐包开启', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000)
  vi.spyOn(Math, 'random').mockReturnValue(0.2)
  const before = await inventory({ basic: 3, rare: 2, mega: 1 })
  const resolve = vi.fn(async (ids: string[]) => tracks.filter((r) => ids.includes(r.recordingId)))
  const all = await db.drawIndexedPacks(tracks, [], 'all', 'rare', 'all', low, undefined, resolve)
  expect(resolve).toHaveBeenCalledOnce()
  const saved = await db.loadProfile()
  await db.restoreBackup(serializeBackup(before), 'overwrite', tracks, [])
  expect(await db.drawPacks(tracks, [], 'all', 'rare', 'all', low)).toEqual(all)
  await db.restoreBackup(serializeBackup(before), 'overwrite', tracks, [])
  // 逐包开启会重建余下录音池，同一随机数可能对应池内不同的录音。
  const ranks = []
  for (const kind of ['rare', 'rare', 'basic', 'basic', 'basic', 'mega'] as const) {
    const result = await db.drawPacks(tracks, [], 'all', kind, 1, low)
    ranks.push(...result.batch.map((card) => card.rarity))
  }
  expect(all.batch.map((card) => card.rarity)).toEqual(ranks)
  expect(all.quantity).toBe(6)
  expect(saved.game).toEqual(await db.loadGame())
})

it('分片等待期间库存变化时放弃全部开启，不会吞掉其他页面刚领取的包', async () => {
  const before = await inventory({ rare: 2 }, 1)
  vi.spyOn(Math, 'random').mockReturnValue(0)
  await expect(db.drawIndexedPacks(tracks, [], 'all', 'rare', 'all', low, undefined, async (ids) => {
    await db.claimAllChests()
    return tracks.filter((r) => ids.includes(r.recordingId))
  })).rejects.toThrow(/库存/)
  const saved = await db.loadProfile()
  expect(saved.game.stock).toEqual({ ...before.game.stock, basic: 11 })
  expect(saved.game.opened).toBe(0)
  expect(saved.owned).toEqual([])
  expect(saved.melodies).toEqual([])
  expect(saved.history).toEqual([])
})

it('读取分片失败、历史写入失败及空库存都不产生部分结算，录音专题不能全开', async () => {
  const empty = await inventory({ basic: 0 })
  await expect(db.drawPacks(tracks, [], 'all', 'basic', 'all')).rejects.toThrow(/暂无/)
  await expect(db.drawPacks(tracks, [], 'all', 'theme', 'all')).rejects.toThrow(/专题/)
  expect(await db.loadProfile()).toEqual(empty)
  const before = await inventory({ basic: 2, rare: 2 })
  await expect(db.drawIndexedPacks(tracks, [], 'all', 'basic', 'all', low, undefined, async () => []))
    .rejects.toThrow(/详情/)
  expect(await db.loadProfile()).toEqual(before)
  const originalAdd = IDBObjectStore.prototype.add
  vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (this: IDBObjectStore, ...args) {
    if (this.name === 'history') throw new DOMException('空间不足', 'QuotaExceededError')
    return originalAdd.apply(this, args)
  })
  await expect(db.drawPacks(tracks, [], 'all', 'basic', 'all', low)).rejects.toThrow(/保存/)
  expect(await db.loadProfile()).toEqual(before)
})

it('会话一次操作只发一批，真实包数与总卡数独立，之后单开清除全开标记', async () => {
  vi.stubGlobal('window', { setTimeout })
  const { openPack, update, useSession } = await import('./session')
  const { game } = await inventory({ basic: 2, rare: 1 })
  update({ catalog: tracks, pack: 'basic', game })
  await Promise.all([openPack(0, 'all'), openPack(0, 'all')])
  expect(useSession.getState()).toMatchObject({ busy: false, openedAll: true, quantity: 3, error: '' })
  expect(useSession.getState().batch).toHaveLength(5)
  expect((await db.loadGame()).opened).toBe(3)
  await db.claimSupply()
  await openPack(0)
  expect(useSession.getState()).toMatchObject({ openedAll: false, openedLabel: '基础包', quantity: 1 })
})

it('主题/日音/流派/年代/整专库存包优先抽取匹配范围录音，范围集齐后自动补充全库录音', async () => {
  const diverse: Recording[] = [
    { ...tracks[0], recordingId: 'jp-1', songId: 'jp-1', region: '日本', genre: '摇滚', year: 2024, themes: ['asia'] },
    { ...tracks[1], recordingId: 'jp-2', songId: 'jp-2', region: '日本', genre: '流行', year: 2023, themes: ['asia'] },
    { ...tracks[2], recordingId: 'cn-1', songId: 'cn-1', region: '中国台湾', genre: '流行', year: 1998, themes: ['mandarin'] },
    { ...tracks[3], recordingId: 'us-1', songId: 'us-1', region: '北美', genre: '电子', year: 2015, themes: ['global'] },
  ]
  await inventory({ basic: 0, jpop: 1 })
  const res = await db.drawPacks(diverse, [], 'all', 'jpop', 1, low)
  expect(res.batch).toHaveLength(3)
  const ids = res.batch.map((c) => ('record' in c ? c.record.recordingId : ''))
  // 前两张必中日本录音，第三张因日本池已空自动补足全库其余录音
  expect(ids.slice(0, 2).sort()).toEqual(['jp-1', 'jp-2'])
  expect(['cn-1', 'us-1']).toContain(ids[2])
})
