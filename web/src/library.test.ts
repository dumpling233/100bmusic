import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { collect, loadLibrary, parseCatalog, toggleFavorite, type Recording } from './library'

const studio: Recording = {
  songId: 'sunny-day',
  recordingId: 'studio',
  title: '晴天',
  artist: '周杰伦',
  album: '叶惠美',
  year: 2003,
  track: 3,
  version: '录音室版',
  themes: ['mandarin', 'asia'],
}
const live: Recording = {
  ...studio,
  recordingId: 'live',
  album: '无与伦比演唱会',
  year: 2004,
  track: 4,
  version: '现场版',
  themes: ['asia'],
}
const catalog = [studio, live]

describe('曲库数据校验', () => {
  it('保留同一首歌的两版录音，拒绝重复录音编号', () => {
    expect(parseCatalog({ schemaVersion: 1, recordings: catalog })).toEqual(catalog)
    expect(() => parseCatalog({ schemaVersion: 1, recordings: [studio, studio] })).toThrow(/重复/)
  })

  it('拒绝空曲库和未知版本', () => {
    expect(() => parseCatalog({ schemaVersion: 1, recordings: [] })).toThrow()
    expect(() => parseCatalog({ schemaVersion: 2, recordings: catalog })).toThrow()
  })

  it.each([
    { title: ' ' },
    { songId: null },
    { recordingId: ' studio' },
    { year: '2003' },
    { track: 0 },
    { themes: ['all'] },
    { themes: [] },
    { themes: ['asia', 'asia'] },
  ])('拒绝错误字段 %j', (invalid) => {
    expect(() => parseCatalog({ schemaVersion: 1, recordings: [{ ...studio, ...invalid }] })).toThrow()
  })
})

describe('本地收藏', () => {
  afterEach(async () => {
    const db = new Dexie('100b-music')
    try {
      await db.open()
      await db.table('owned').clear()
    } finally {
      db.close()
    }
  })

  it('只返回所选主题中尚未获得的录音，不足一包时不补重复卡', async () => {
    expect(await collect(catalog, 'scores', 3)).toEqual([])
    expect(await collect(catalog, 'mandarin', 3)).toEqual([studio])
    expect(await collect(catalog, 'asia', 3)).toEqual([live])
    expect(await collect(catalog, 'all', 3)).toEqual([])
    expect(await loadLibrary()).toHaveLength(2)
  })

  it('来自两个独立连接的并发请求不会重复发卡', async () => {
    vi.resetModules()
    const other = await import('./library')
    const batches = await Promise.all([
      collect(catalog, 'all', 1),
      other.collect(catalog, 'asia', 1),
      collect(catalog, 'all', 1),
    ])
    expect(
      batches
        .flat()
        .map((r) => r.recordingId)
        .sort(),
    ).toEqual(['live', 'studio'])
    expect(await other.loadLibrary()).toHaveLength(2)
  })

  it('重新打开后保留录音与喜欢标记，取消喜欢不影响已获得状态', async () => {
    await collect(catalog, 'mandarin', 1)
    await toggleFavorite(studio.recordingId)
    vi.resetModules()
    const reopened = await import('./library')
    expect(await reopened.loadLibrary()).toEqual([
      { recordingId: 'studio', favorite: true, collectedAt: expect.any(Number) },
    ])
    await reopened.toggleFavorite('studio')
    expect((await loadLibrary())[0].favorite).toBe(false)
    await expect(toggleFavorite('live')).rejects.toThrow(/尚未收集/)
    expect(await reopened.collect(catalog, 'all', 2)).toEqual([live])
  })

  it('写入失败时整包回滚', async () => {
    await expect(collect([studio, studio], 'all', 2)).rejects.toThrow()
    expect(await loadLibrary()).toEqual([])
  })
})
