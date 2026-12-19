import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Album, Recording, RecordingIndex } from './library'
import { themeProgress } from './themes'

const records: Recording[] = Array.from({ length: 10 }, (_, i) => ({
  songId: 's' + Math.floor(i / 2),
  recordingId: 'r' + i,
  title: '曲目 ' + Math.floor(i / 2),
  album: '专辑',
  version: i % 2 ? '现场版' : '录音室版',
  track: 1 + i,
  artist: '歌手',
  year: 2001,
  genre: '流行',
  region: '亚洲',
  themes: [i < 3 ? 'asia' : 'global'],
}))
const index: RecordingIndex[] = records.map(
  ({ recordingId, songId, artist, year, genre, region, themes }) => ({
    recordingId,
    songId,
    artist,
    year,
    genre,
    region,
    themes,
  }),
)
const album: Album = {
  albumId: 'a',
  title: '专辑',
  artist: '歌手',
  year: 2001,
  trackCount: 3,
  recordingIds: ['r0', 'r1', 'r2'],
}
const original = Dexie.dependencies.indexedDB
let db: typeof import('./library')
async function freshDB() {
  Dexie.dependencies.indexedDB = new IDBFactory()
  vi.resetModules()
  return import('./library')
}
beforeEach(async () => {
  db = await freshDB()
})
afterEach(() => {
  vi.restoreAllMocks()
  Dexie.dependencies.indexedDB = original
})
const low = () => 0
const high = () => 0.999999
// 以曲库顺序返回，最终翻卡顺序应由抽取顺序决定。
const details = async (ids: string[]) => records.filter((r) => ids.includes(r.recordingId))

it('只有旋律或目标列表为空时无需加载任何详情', async () => {
  const resolve = vi.fn(details)
  const first = await db.drawIndexedPacks(index, [], 'all', 'basic', 1, low, undefined, resolve)
  expect(first.batch[0]).toHaveProperty('melody')
  const before = await db.loadProfile()
  const empty = await db.drawIndexedPacks(index, [], 'all', 'theme', 1, low, { kind: 'wishes' }, resolve)
  expect(empty.batch).toEqual([])
  expect(await db.loadProfile()).toEqual(before)
  expect(resolve).not.toHaveBeenCalled()
})

it('仅取命中的录音，按抽取顺序返回，使用完整索引计算主题、专辑与勋章', async () => {
  const albums = db.parseAlbums({ schemaVersion: 1, albums: [album] }, index)
  const resolve = vi.fn(details)
  const result = await db.drawIndexedPacks(index, albums, 'asia', 'theme', 1, low, undefined, resolve)
  expect(resolve).toHaveBeenCalledExactlyOnceWith(['r0', 'r2', 'r1'])
  expect(result.batch.map((c) => 'record' in c && c.record)).toEqual([records[0], records[2], records[1]])
  expect(result.receipt.achievements).toContain('一曲两版')
  expect(await db.loadRewards()).toMatchObject([{ albumId: 'a' }])
  expect(themeProgress(index, await db.loadLibrary())[0]).toEqual({ count: 3, total: 10 })
  expect((await db.loadProfile()).history).toHaveLength(1)
})

it('分片和旧整库的连开结果、结算与随机数消耗一致', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(1700000000000)
  vi.spyOn(Math, 'random').mockReturnValue(0.13)
  const random = vi.fn(high)
  const direct = await db.drawPacks(records, [album], 'all', 'basic', 10, random)
  const count = random.mock.calls.length
  const game = await db.loadGame()
  db = await freshDB()
  random.mockClear()
  const resolve = vi.fn(details)
  const split = await db.drawIndexedPacks(index, [album], 'all', 'basic', 10, random, undefined, resolve)
  expect(resolve).toHaveBeenCalledOnce()
  expect(split).toEqual(direct)
  expect(random).toHaveBeenCalledTimes(count)
  expect(await db.loadGame()).toEqual(game)
})

it('缺失、重复、编号错误、格式错误及读取失败均不得扣包或保存部分旋律', async () => {
  const before = await db.loadProfile()
  for (const resolve of [
    async () => {
      throw new Error('分片载入失败')
    },
    async () => [],
    async () => [records[0]],
    async () => [records[9], records[9]],
    async () => [{ ...records[9], title: '' }],
  ]) {
    await expect(
      db.drawIndexedPacks(index, [album], 'all', 'basic', 2, high, undefined, resolve),
    ).rejects.toThrow(/分片|详情/)
    expect(await db.loadProfile()).toEqual(before)
  }
})

it('分片等待期间另一页面可写入，重新预选时只补查新命中的录音', async () => {
  const resolve = vi.fn(async (ids: string[]) => {
    if (ids.includes('r0')) await db.collect([records[0]], 'all', 1)
    return details(ids)
  })
  const result = await db.drawIndexedPacks(index, [], 'all', 'theme', 1, low, undefined, resolve)
  expect(resolve.mock.calls).toEqual([[['r0', 'r9', 'r8']], [['r1']]])
  expect(result.batch.map((c) => 'record' in c && c.record.recordingId)).toEqual(['r1', 'r9', 'r8'])
  const after = await db.loadProfile()
  expect(after.owned).toHaveLength(4)
  expect(after.game.opened).toBe(1)
  expect(after.history).toHaveLength(1)
})

it('等待期间撤销心愿时不再发卡，库存被耗尽时不会重复扣除', async () => {
  await db.toggleWish(index, 'r0')
  const empty = await db.drawIndexedPacks(
    index,
    [album],
    'all',
    'theme',
    1,
    low,
    { kind: 'wishes' },
    async (ids) => {
      await db.toggleWish(index, 'r0')
      return details(ids)
    },
  )
  expect(empty.batch).toHaveLength(0)
  expect((await db.loadGame()).opened).toBe(0)
  await expect(
    db.drawIndexedPacks(index, [album], 'all', 'basic', 2, high, undefined, async (ids) => {
      await db.drawPacks(records, [album], 'all', 'basic', 10, low)
      return details(ids)
    }),
  ).rejects.toThrow(/库存不足/)
  expect(await db.loadProfile()).toMatchObject({
    game: { opened: 10, melodyCount: 10 },
    owned: [],
    rewards: [],
  })
})

it('连续并发抢先收藏时停止补查，不进入无限重试，也不保存失败批次', async () => {
  const resolve = vi.fn(async (ids: string[]) => {
    await db.collect(await details(ids.slice(0, 1)), 'all', 1)
    return details(ids)
  })
  await expect(db.drawIndexedPacks(index, [], 'all', 'theme', 1, low, undefined, resolve)).rejects.toThrow(
    /其他页面/,
  )
  expect(resolve).toHaveBeenCalledTimes(3)
  const after = await db.loadProfile()
  expect(after.owned).toHaveLength(3)
  expect(after.history).toEqual([])
  expect(after.game.opened).toBe(0)
})

it('详情返回后，历史写入失败会回滚同批的收藏、心愿、奖励和成长', async () => {
  await db.toggleWish(index, 'r1')
  const before = await db.loadProfile()
  const original = IDBObjectStore.prototype.add
  vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (this: IDBObjectStore, ...args) {
    if (this.name === 'history') throw new DOMException('空间不足', 'QuotaExceededError')
    return original.apply(this, args)
  })
  await expect(
    db.drawIndexedPacks(index, [album], 'asia', 'theme', 1, low, undefined, details),
  ).rejects.toThrow(/保存/)
  expect(await db.loadProfile()).toEqual(before)
})
