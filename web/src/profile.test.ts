import 'fake-indexeddb/auto'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseBackupFile, serializeBackup } from './backup'
import { newGame } from './game'
import type { Album, Recording } from './library'
import { HISTORY_LIMIT, type Snapshot } from './profile'

const records: Recording[] = Array.from({ length: 12 }, (_, index) => ({
  recordingId: 'r' + index,
  songId: 's' + Math.floor(index / 2),
  artist: index < 8 ? '歌手甲' : '歌手乙',
  album: '专辑',
  version: index % 2 ? '现场' : '录音室',
  title: '曲目' + Math.floor(index / 2),
  track: index + 1,
  year: 2010,
  themes: [index % 2 ? 'global' : 'asia'],
}))
const album: Album = {
  albumId: 'a',
  title: '专辑',
  artist: '歌手甲',
  year: 2010,
  trackCount: 4,
  recordingIds: ['r0', 'r1', 'r2', 'r3'],
}
const low = () => 0
const wish = { kind: 'wishes' } as const
const artist = { kind: 'artist', artist: '歌手甲' } as const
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
  vi.restoreAllMocks()
})

describe('本机收藏室', () => {
  it('版本 3 的存档原样升级，保留成长和种子，没有虚构开包明细', async () => {
    const db = new Dexie('100b-music')
    db.version(1).stores({ owned: 'recordingId, collectedAt' })
    db.version(2).stores({ albumRewards: 'albumId' })
    db.version(3).stores({ game: '', melodies: 'id, collectedAt' })
    const melody = { id: 1, seed: 22, rarity: 'N', collectedAt: 8, favorite: true }
    const game = { ...newGame(), xp: 2, opened: 1, melodySalt: 44, melodyCount: 1, trophies: ['warmup'] }
    game.counts.N = 1
    game.stock.basic--
    const legacy = { ...game }
    Reflect.deleteProperty(legacy, 'openedByPack')
    await db.table('game').put(legacy, 'local')
    await db.table('melodies').add(melody)
    db.close()
    const data = await store.loadProfile()
    expect(data).toMatchObject({ game, melodies: [melody], wishes: [], history: [], playlists: [] })
    expect(parseBackupFile(serializeBackup(data), records, [album]).snapshot).toEqual(data)
    await store.drawPacks(records, [album], 'all', 'basic', 1, low)
    expect(await store.loadGame()).toMatchObject({ opened: 2, openedByPack: { ...game.openedByPack, basic: 1 } })
  })

  it('心愿按录音版本定向，清空后再次开启没有额外结算', async () => {
    await expect(store.toggleWish(records, 'missing')).rejects.toThrow()
    for (const i of [1, 3, 7, 9]) await store.toggleWish(records, 'r' + i)
    const a = await store.drawPacks(records, [album], 'asia', 'theme', 1, low, wish)
    expect(a.batch).toHaveLength(3)
    expect(a.batch.every((item) => 'record' in item && item.record.version === '现场')).toBe(true)
    expect((await store.loadProfile()).wishes).toHaveLength(1)
    await store.drawPacks(records, [album], 'asia', 'theme', 1, low, wish)
    const done = await store.loadProfile()
    expect(done.owned.map((row) => row.recordingId).sort()).toEqual(['r1', 'r3', 'r7', 'r9'])
    expect(done.wishes).toEqual([])
    expect(done.game.stock).toEqual(newGame().stock)
    expect(done.history).toHaveLength(2)
    await expect(store.toggleWish(records, 'r1')).rejects.toThrow(/已收集/)
    await store.drawPacks(records, [album], 'asia', 'theme', 1, low, wish)
    expect(await store.loadProfile()).toEqual(done)
  })

  it('首张解锁后只收集同一歌手的剩余版本，跨页共享进度', async () => {
    await expect(store.drawPacks(records, [], 'all', 'theme', 1, low, artist)).rejects.toThrow(/第一张/)
    await expect(store.drawPacks(records, [], 'all', 'basic', 1, low, artist)).rejects.toThrow()
    await store.collect(records.slice(0, 1), 'all', 1)
    const second = await connect()
    await Promise.all(
      [store, second, store].map((db) => db.drawPacks(records, [album], 'global', 'theme', 1, low, artist)),
    )
    const data = await store.loadProfile()
    expect(data.history).toHaveLength(3)
    expect(data.history.every((h) => h.label === '歌手 · 歌手甲')).toBe(true)
    expect(data.owned.map((r) => r.recordingId).sort()).toEqual(
      album.recordingIds.concat('r4', 'r5', 'r6', 'r7'),
    )
  })

  it('自选会移除心愿且不产生历史，两个页面同时兑同一心愿只写一次', async () => {
    await store.collect(records.slice(0, 3), 'all', 3, [album])
    await store.toggleWish(records, 'r3')
    const second = await connect()
    await store.redeemAlbum([album], 'a', 'r3', records)
    expect((await second.drawPacks(records, [album], 'all', 'theme', 1, low, wish)).batch).toEqual([])
    expect(await store.loadProfile()).toMatchObject({ wishes: [], history: [] })
    await store.toggleWish(records, 'r5')
    const batches = await Promise.all(
      [store, second].map((db) => db.drawPacks(records, [album], 'all', 'theme', 1, low, wish)),
    )
    expect(batches.flatMap((b) => b.batch)).toHaveLength(1)
    expect((await store.loadProfile()).history).toHaveLength(1)
  })

  it('历史包含连开的原始顺序、旋律种子、XP，超过上限仅淘汰最早明细', async () => {
    const opened = await store.drawPacks(records, [], 'all', 'basic', 5, low)
    const first = (await store.loadProfile()).history[0]
    expect(first).toMatchObject({ quantity: 5, label: '基础包', xp: opened.receipt.xp })
    expect(first.cards).toEqual(
      opened.batch.map((b) =>
        'melody' in b
          ? { seed: b.melody.seed, rarity: b.rarity }
          : { recordingId: b.record.recordingId, rarity: b.rarity },
      ),
    )
    const now = vi.spyOn(Date, 'now')
    for (let i = 1; i <= HISTORY_LIMIT; i++) {
      now.mockReturnValue(first.openedAt + i)
      if (i % 5 === 1) await store.claimSupply(i * 300000)
      await store.drawPacks(records, [], 'all', 'basic', 1, low)
    }
    const data = await store.loadProfile()
    expect(data.history).toHaveLength(HISTORY_LIMIT)
    expect(data.history[0].openedAt).toBe(first.openedAt + HISTORY_LIMIT)
    expect(data.history.at(-1)?.openedAt).toBe(first.openedAt + 1)
    expect(data.game.opened).toBe(HISTORY_LIMIT + 5)
  })

  it('历史存储失败时也回滚心愿与本次开包', async () => {
    await store.toggleWish(records, 'r1')
    const before = await store.loadProfile()
    const add = IDBObjectStore.prototype.add
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === 'history') throw new DOMException('空间不足', 'QuotaExceededError')
      return add.apply(this, args)
    })
    await expect(store.drawPacks(records, [album], 'all', 'theme', 1, low, wish)).rejects.toThrow()
    expect(await store.loadProfile()).toEqual(before)
  })
})

describe('本机歌单', () => {
  const a = { recordingId: 'r0' }
  const b = { recordingId: 'r1' }
  const c = { recordingId: 'r2' }

  it('版本 4 只新增空歌单表，原有心愿与历史可往返导出', async () => {
    const db = new Dexie('100b-music')
    db.version(4).stores({
      owned: 'recordingId, collectedAt',
      albumRewards: 'albumId',
      game: '',
      melodies: 'id, collectedAt, &seed',
      wishes: 'recordingId, addedAt',
      history: 'id, openedAt',
    })
    const wish = { ...b, addedAt: 1 }
    const log = {
      id: 'a'.repeat(32),
      openedAt: 1,
      label: '专题',
      quantity: 1,
      xp: 1,
      cards: [{ ...a, rarity: 'N' }],
    }
    await db.table('owned').add({ ...a, collectedAt: 1, favorite: false })
    await db.table('wishes').add(wish)
    await db.table('history').add(log)
    db.close()
    const data = await store.loadProfile()
    expect(data).toMatchObject({ owned: [a], history: [log], wishes: [wish], playlists: [] })
    expect(parseBackupFile(serializeBackup(data), records, [album]).snapshot).toEqual(data)
    await store.createPlaylist('从旧收藏新建', [a])
    expect((await store.loadProfile()).playlists[0].items).toEqual([a])
  })

  it('混排同曲的不同版本和原创旋律，按稳定引用移动，删除歌单不影响收藏', async () => {
    await store.collect(records.slice(0, 2), 'all', 2)
    await store.drawPacks([], [], 'all', 'basic', 1, low)
    const before = await store.loadProfile()
    const tune = { seed: before.melodies[0].seed }
    const id = await store.createPlaylist(' 夜听 ', [a, a, tune])
    expect(id).toMatch(/^[a-f0-9]{32}$/)
    await store.addPlaylistItems(id, [a, b, tune, b])
    await expect(store.addPlaylistItems(id, [b])).rejects.toThrow(/已在歌单/)
    const read = async () => (await store.loadProfile()).playlists[0]
    expect(await read()).toMatchObject({ id, name: '夜听', items: [a, tune, b] })
    await expect(store.movePlaylistItem(id, a, -1)).rejects.toThrow()
    await expect(store.movePlaylistItem(id, b, 1)).rejects.toThrow()
    await store.movePlaylistItem(id, tune, -1)
    expect((await read()).items).toEqual([tune, a, b])
    await store.movePlaylistItem(id, a, 1)
    await store.removePlaylistItem(id, b)
    await store.renamePlaylist(id, '次日')
    expect(await read()).toMatchObject({ id, name: '次日', items: [tune, a] })
    await store.deletePlaylist(id)
    expect(await store.loadProfile()).toEqual(before)
  })

  it('名称和引用逐条校验，批量加入失败不产生部分写入', async () => {
    await store.collect(records.slice(0, 2), 'all', 2)
    for (const name of [' ', '歌'.repeat(41), '甲\0乙'])
      await expect(store.createPlaylist(name)).rejects.toThrow(/歌单名称/)
    await expect(store.createPlaylist('新建', [a, c])).rejects.toThrow(/收藏/)
    const id = await store.createPlaylist('歌'.repeat(40), [a])
    const before = await store.loadProfile()
    await expect(store.renamePlaylist(id, '')).rejects.toThrow()
    await expect(store.addPlaylistItems(id, [])).rejects.toThrow()
    await expect(store.addPlaylistItems(id, [b, { seed: 0 }])).rejects.toThrow(/收藏/)
    await expect(store.addPlaylistItems(id, [b, c])).rejects.toThrow(/收藏/)
    await expect(store.addPlaylistItems(id, [{ ...a, seed: 0 }])).rejects.toThrow(/格式/)
    await expect(store.removePlaylistItem(id, b)).rejects.toThrow(/已不在/)
    expect(await store.loadProfile()).toEqual(before)
  })

  it('两页并发修改保留双方新增项，旧页不能恢复已删除的歌单', async () => {
    await store.collect(records.slice(0, 3), 'all', 3)
    const id = await store.createPlaylist('并发')
    const second = await connect()
    await Promise.all([store.addPlaylistItems(id, [a, b]), second.addPlaylistItems(id, [b, c])])
    const list = (await second.loadProfile()).playlists[0]
    expect(list.items).toHaveLength(3)
    expect(list.items).toEqual(expect.arrayContaining([a, b, c]))
    await second.removePlaylistItem(id, b)
    await expect(store.movePlaylistItem(id, b, 1)).rejects.toThrow(/已不在/)
    await second.deletePlaylist(id)
    await expect(store.addPlaylistItems(id, [a])).rejects.toThrow(/不存在/)
    await expect(store.renamePlaylist(id, '旧名称')).rejects.toThrow(/不存在/)
    expect((await store.loadProfile()).playlists).toEqual([])
  })

  it('合并旧版文件保留歌单，覆盖清空歌单并返回可完整恢复的备份', async () => {
    const legacy = JSON.parse(serializeBackup(await store.loadProfile()))
    legacy.version = 1
    delete legacy.snapshot.playlists
    await store.collect(records.slice(0, 1), 'all', 1)
    await store.createPlaylist('本机', [a])
    const current = await store.loadProfile()
    await store.restoreBackup(JSON.stringify(legacy), 'merge', records, [])
    expect(await store.loadProfile()).toEqual(current)
    const saved = await store.restoreBackup(JSON.stringify(legacy), 'overwrite', records, [])
    expect(saved).toEqual(current)
    expect((await store.loadProfile()).playlists).toEqual([])
    await store.restoreBackup(serializeBackup(saved), 'overwrite', records, [])
    expect(await store.loadProfile()).toEqual(current)
  })

  it('按确认时最新曲序合并两个页面的改动，旋律编号重排不影响歌单', async () => {
    await store.collect(records.slice(0, 3), 'all', 3)
    const id = await store.createPlaylist('旧名称', [a])
    const incoming = await store.loadProfile()
    incoming.melodies = [{ id: 1, seed: 0, collectedAt: 3, rarity: 'N', favorite: false }]
    incoming.game.melodyCount = 1
    incoming.playlists[0].items = [c, a, { seed: 0 }]
    const file = serializeBackup(incoming)
    const second = await connect()
    const local = await second.loadProfile()
    local.melodies = [{ ...incoming.melodies[0], seed: 33 }]
    local.game.melodyCount = 1
    await second.restoreBackup(serializeBackup(local), 'overwrite', records, [])
    await second.renamePlaylist(id, '新名称')
    await second.addPlaylistItems(id, [b, { seed: 33 }])
    await second.movePlaylistItem(id, b, -1)
    const before = await second.loadProfile()
    expect(await store.restoreBackup(file, 'merge', records, [])).toEqual(before)
    const after = await store.loadProfile()
    expect(after.playlists).toMatchObject([
      { id, name: '新名称', items: [b, a, { seed: 33 }, c, { seed: 0 }] },
    ])
    expect(after.melodies.find((m) => m.seed === 0)?.id).toBe(2)
    await store.restoreBackup(file, 'merge', records, [])
    expect(await store.loadProfile()).toEqual(after)
  })

  it('覆盖后旧页不能把失效曲目加入歌单，导入写歌单失败时整笔回滚', async () => {
    const id = await store.createPlaylist('空单')
    const empty = await store.loadProfile()
    await store.collect(records.slice(0, 2), 'all', 2)
    await store.addPlaylistItems(id, [a])
    const local = await store.loadProfile()
    const second = await connect()
    await second.restoreBackup(serializeBackup(empty), 'overwrite', records, [])
    await expect(store.addPlaylistItems(id, [b])).rejects.toThrow(/收藏/)
    const add = IDBObjectStore.prototype.add
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === 'playlists') throw new DOMException('空间不足', 'QuotaExceededError')
      return add.apply(this, args)
    })
    await expect(store.restoreBackup(serializeBackup(local), 'overwrite', records, [])).rejects.toThrow(
      /未能保存/,
    )
    expect(await store.loadProfile()).toEqual(empty)
  })
})

describe('导入时一次性写入', () => {
  const restore = (data: Snapshot, mode: 'merge' | 'overwrite') =>
    store.restoreBackup(serializeBackup(data), mode, records, [album])
  it('合并后新达标的奖杯和专辑只解锁一次，重复导入不会恢复已用自选', async () => {
    await store.collect(records.slice(0, 2), 'all', 2)
    await store.toggleWish(records, 'r2')
    const incoming = await store.loadProfile()
    incoming.owned = records
      .slice(2, 11)
      .filter((r) => r.recordingId !== 'r3')
      .map(({ recordingId }) => ({ recordingId, collectedAt: 1, favorite: false }))
    incoming.wishes = []
    await restore(incoming, 'merge')
    const merged = await store.loadProfile()
    expect(merged).toMatchObject({
      wishes: [],
      game: { trophies: ['a-side'], xp: 4 },
      rewards: [{ albumId: 'a' }],
    })
    await restore(incoming, 'merge')
    expect(await store.loadProfile()).toEqual(merged)
    await store.redeemAlbum([album], 'a', 'r3', records)
    await restore(merged, 'merge')
    await expect(store.redeemAlbum([album], 'a', 'r3', records)).rejects.toThrow(/已使用/)
    expect((await store.loadProfile()).game.xp).toBe(4)
  })
  it('覆盖返回操作前的完整备份，可往返恢复全部表', async () => {
    const empty = await store.loadProfile()
    await store.drawPacks(records, [album], 'all', 'basic', 4, low)
    await store.collect(records.slice(0, 3), 'all', 3, [album])
    await store.toggleWish(records, 'r11')
    await store.toggleFavorite('r1')
    const current = await store.loadProfile()
    const previous = await restore(empty, 'overwrite')
    expect(previous).toEqual(current)
    expect(await store.loadProfile()).toEqual(empty)
    await restore(previous, 'overwrite')
    expect(await store.loadProfile()).toEqual(current)
  })
  it('解析错误和清空后写入失败均保持原数据', async () => {
    const empty = await store.loadProfile()
    await store.drawPacks(records, [album], 'all', 'theme', 1, low)
    await store.toggleWish(records, 'r5')
    const before = await store.loadProfile()
    await expect(store.restoreBackup('{}', 'overwrite', records, [])).rejects.toThrow()
    expect(await store.loadProfile()).toEqual(before)
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
      throw new DOMException('空间不足', 'QuotaExceededError')
    })
    await expect(restore(empty, 'overwrite')).rejects.toThrow(/未能保存/)
    expect(await store.loadProfile()).toEqual(before)
  })
  it('其他标签页覆盖后，旧卡的喜欢操作不会改动同编号的另一张旋律', async () => {
    await store.drawPacks([], [], 'all', 'basic', 1, low)
    const data = await store.loadProfile()
    const { id, seed } = data.melodies[0]
    data.melodies[0].seed = (seed + 1) >>> 0
    data.history = []
    const second = await connect()
    await second.restoreBackup(serializeBackup(data), 'overwrite', records, [album])
    await expect(store.toggleMelody(id, seed)).rejects.toThrow(/未找到/)
    expect((await second.loadMelodies())[0].favorite).toBe(false)
  })

  it('合并后若新旋律种子已存在，下一张仍能正确入库', async () => {
    await store.drawPacks([], [], 'all', 'basic', 1, low)
    const incoming = await store.loadProfile()
    incoming.melodies[0].seed = (Math.imul(3, 0x9e3779b1) ^ incoming.game.melodySalt!) >>> 0
    incoming.history = []
    await restore(incoming, 'merge')
    await store.drawPacks([], [], 'all', 'basic', 1, low)
    const data = await store.loadProfile()
    expect(data.game.melodyCount).toBe(3)
    expect(new Set(data.melodies.map((m) => m.seed)).size).toBe(3)
    expect(parseBackupFile(serializeBackup(data), records, []).snapshot).toEqual(data)
  })
})
