import { expect, it } from 'vitest'
import type { Owned, Recording } from './library'
import { indexGallery, orderGallery, searchGallery } from './galleryIndex'
import { themeProgress } from './themes'

const example: Recording = {
  songId: 'a',
  recordingId: 'a1',
  title: 'A Summer’s Song',
  artist: 'Band',
  album: '四季',
  track: 1,
  year: 2001,
  version: '录音室版',
  region: '英国',
  genre: '摇滚',
  themes: ['asia', 'global'],
}

it('跨主题录音在全曲中只算一次，下架条目不影响主题和图鉴，已拥有按时间倒序', () => {
  const catalog = [
    example,
    { ...example, recordingId: 'a2', version: '现场版' },
    { ...example, recordingId: 'b1', songId: 'b', themes: ['asia' as const] },
  ]
  const items: Owned[] = ['a1', 'gone', 'a2'].map((recordingId, collectedAt) => ({
    recordingId,
    collectedAt,
    favorite: true,
  }))
  const index = indexGallery(catalog)
  const gallery = orderGallery(index, new Map(items.map((i) => [i.recordingId, i])))
  expect([index.songs, gallery.songs, gallery.count]).toEqual([2, 1, 2])
  expect(gallery.rows.map((r) => r.record.recordingId)).toEqual(['a2', 'a1', 'b1'])
  expect(themeProgress(catalog, items)).toEqual([
    { count: 2, total: 3 },
    { count: 0, total: 0 },
    { count: 2, total: 2 },
    { count: 2, total: 3 },
    { count: 0, total: 0 },
  ])
})

it('两万条模拟录音只规范化一次，连续缩小搜索范围时无需重新读取曲名', () => {
  let reads = 0
  const catalog = Array.from({ length: 20000 }, (_, i) => ({
    ...example,
    recordingId: 'rec-' + i,
    songId: 'song-' + i,
    get title() {
      reads++
      return i === 19999 ? example.title : '秋天'
    },
  }))
  const gallery = orderGallery(indexGallery(catalog), new Map())
  for (const query of ['英', '英国 摇滚', '英国 摇滚 ２００１', "英国 summer's 摇滚 ２００１"]) {
    const matches = searchGallery(gallery, query, 'global', '', 2)
    expect(matches).toHaveLength(query.includes('summer') ? 1 : catalog.length)
    expect(matches.at(-1)?.record.recordingId).toBe('rec-19999')
  }
  expect(reads).toBe(catalog.length)
})
