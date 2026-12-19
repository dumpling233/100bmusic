import 'fake-indexeddb/auto'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { albumThreshold, parseAlbums, type Album, type Recording } from './library'

const tracks: Recording[] = Array.from({ length: 11 }, (_, i) => ({
  songId: `song-${i}`,
  recordingId: `studio-${i}`,
  title: i === 2 ? '晴天' : `曲目 ${i + 1}`,
  artist: '周杰伦',
  album: '叶惠美',
  year: 2003,
  track: i + 1,
  version: '录音室版',
  themes: ['mandarin'],
}))
const live = { ...tracks[2], recordingId: 'live', version: '现场版', album: '演唱会' }
const album: Album = {
  albumId: 'studio',
  title: '叶惠美',
  artist: '周杰伦',
  year: 2003,
  trackCount: tracks.length,
  recordingIds: tracks.map((r) => r.recordingId),
}
const ids = album.recordingIds
const catalog = { schemaVersion: 1, recordings: [...tracks, live] }

describe('专辑清单', () => {
  it('兼容旧目录，同一录音可以出现在多个专辑中', () => {
    expect(parseAlbums(catalog, catalog.recordings)).toEqual([])
    const albums = [album, { ...album, albumId: 'other' }]
    expect(parseAlbums({ ...catalog, albums }, catalog.recordings)).toEqual(albums)
  })

  it.each([
    { albums: null },
    { albums: [] },
    { albums: [album, album] },
    { albums: [{ ...album, albumId: ' ' }] },
    { albums: [{ ...album, trackCount: 12 }] },
    { albums: [{ ...album, trackCount: 0, recordingIds: [] }] },
    { albums: [{ ...album, recordingIds: [...ids.slice(0, 10), ids[0]] }] },
    { albums: [{ ...album, recordingIds: [...ids.slice(0, 10), 'unknown'] }] },
  ])('拒绝格式、标识或引用错误的清单 #%#', (input) => {
    expect(() => parseAlbums({ ...catalog, ...input }, catalog.recordings)).toThrow(/专辑/)
  })
})

describe('一次性专辑自选', () => {
  const original = Dexie.dependencies.indexedDB
  let store: typeof import('./library')

  async function connect() {
    vi.resetModules()
    return import('./library')
  }

  beforeEach(async () => {
    // 每项测试使用全新数据库，同一项测试内的不同连接共享它。
    Dexie.dependencies.indexedDB = new IDBFactory()
    store = await connect()
  })

  afterEach(() => {
    Dexie.dependencies.indexedDB = original
  })

  it('7/11 加现场版不达标，补齐目标录音到 8/11 解锁', async () => {
    expect(albumThreshold(11)).toBe(8)
    expect(albumThreshold(10)).toBe(7)
    const seven = tracks.slice(0, 8).filter((r) => r.title !== '晴天')
    await store.collect([...seven, live], 'all', 8, [album])
    expect(await store.loadRewards()).toEqual([])
    await expect(store.redeemAlbum([album], album.albumId, ids[2])).rejects.toThrow(/尚未解锁/)
    await store.collect([tracks[2]], 'mandarin', 1, [album])
    expect(await store.loadRewards()).toEqual([{ albumId: album.albumId, unlockedAt: expect.any(Number) }])
  })

  it('升级 v1 存档时保留喜欢与时间，补发一次机会，曲库调整也不会丢失或重发', async () => {
    const old = new Dexie('100b-music')
    old.version(1).stores({ owned: 'recordingId, collectedAt' })
    const saved = ids
      .slice(0, 8)
      .map((recordingId, i) => ({ recordingId, favorite: i === 1, collectedAt: i }))
    await old.table('owned').bulkAdd(saved)
    old.close()

    await store.syncRewards([album])
    expect(await store.loadLibrary()).toEqual([...saved].reverse())
    const initial = await store.loadRewards()
    expect(initial).toHaveLength(1)
    const expanded = { ...album, recordingIds: [...ids, 'extra'], trackCount: 12 }
    const reopened = await connect()
    await reopened.syncRewards([expanded])
    expect(await reopened.loadRewards()).toEqual(initial)
    await reopened.redeemAlbum([expanded], album.albumId, ids[8])
    await store.syncRewards([album])
    expect(await store.loadRewards()).toEqual([
      { ...initial[0], claimedRecordingId: ids[8], claimedAt: expect.any(Number) },
    ])
    await expect(store.redeemAlbum([album], album.albumId, ids[9])).rejects.toThrow(/已使用/)
    expect(await store.collect([tracks[8]], 'all', 1, [album])).toEqual([])
  })

  it('拒绝其他版本和已拥有录音，保留机会，自选的录音还会点亮其他专辑', async () => {
    const other = { ...album, albumId: 'other', recordingIds: [...ids.slice(1), 'extra'] }
    const albums = [album, other]
    await store.collect(tracks.slice(0, 8), 'all', 8, albums)
    expect(await store.loadRewards()).toHaveLength(1)
    await expect(store.redeemAlbum(albums, album.albumId, live.recordingId)).rejects.toThrow(/本专辑/)
    await expect(store.redeemAlbum(albums, album.albumId, ids[0])).rejects.toThrow(/已收集/)
    await store.redeemAlbum(albums, album.albumId, ids[8])
    expect(await store.loadRewards()).toContainEqual({
      albumId: other.albumId,
      unlockedAt: expect.any(Number),
    })
    expect(await store.loadLibrary()).toContainEqual({
      recordingId: ids[8],
      collectedAt: expect.any(Number),
      favorite: false,
    })
  })

  it('自选写入中断时回滚刚获得的卡，原有机会仍可使用', async () => {
    await store.collect(tracks.slice(0, 8), 'all', 8, [album])
    const before = await store.loadRewards()
    const write = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
      throw new DOMException('存储空间已满', 'QuotaExceededError')
    })
    try {
      await expect(store.redeemAlbum([album], album.albumId, ids[8])).rejects.toThrow(/未能保存/)
    } finally {
      write.mockRestore()
    }
    expect(await store.loadLibrary()).toHaveLength(8)
    expect(await store.loadRewards()).toEqual(before)
    await store.redeemAlbum([album], album.albumId, ids[8])
    expect(await store.loadLibrary()).toHaveLength(9)
  })

  it('两个标签页同时选择不同的卡也只能用一次机会', async () => {
    await store.collect(tracks.slice(0, 8), 'all', 8, [album])
    const second = await connect()
    const attempts = await Promise.allSettled([
      store.redeemAlbum([album], album.albumId, ids[8]),
      second.redeemAlbum([album], album.albumId, ids[9]),
    ])
    expect(attempts.filter((a) => a.status === 'fulfilled')).toHaveLength(1)
    expect(attempts.find((a) => a.status === 'rejected')?.reason.message).toMatch(/已使用/)
    expect(await store.loadLibrary()).toHaveLength(9)
    expect([ids[8], ids[9]]).toContain((await store.loadRewards())[0].claimedRecordingId)
  })

  it('开包与自选同时收集同一录音，仅成功自选时才消耗机会', async () => {
    await store.collect(tracks.slice(0, 8), 'all', 8, [album])
    const second = await connect()
    const [batch, claimed] = await Promise.all([
      store.collect([tracks[8]], 'all', 1, [album]),
      second.redeemAlbum([album], album.albumId, ids[8]).then(
        () => true,
        (error) => {
          expect(error.message).toMatch(/已收集/)
          return false
        },
      ),
    ])
    expect(batch.length + Number(claimed)).toBe(1)
    expect(await store.loadLibrary()).toHaveLength(9)
    expect((await store.loadRewards())[0].claimedRecordingId).toBe(claimed ? ids[8] : undefined)
  })
})
