// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { AlbumArt } from './AlbumArt'
import { Artwork, ArtworkAlbums } from './Artwork'
import { Card } from './Card'
import {
  covers,
  indexCovers,
  indexLocalArt,
  indexRecordingAlbums,
  releaseKey,
  resolveCover,
} from './covers'
import type { Album, Recording } from './library'

const record: Recording = {
  artist: '歌手甲',
  album: '山海',
  year: 2022,
  title: '序曲',
  version: '录音室版',
  themes: ['mandarin'],
  recordingId: 'r1',
  songId: 's1',
  track: 1,
}

const album: Album = {
  albumId: 'a1',
  artist: record.artist,
  title: record.album,
  year: record.year,
  recordingIds: ['r1', 'r2'],
  trackCount: 2,
}

it('目录按艺人、年份、发行名批量匹配，忽略额外路径和其他文件', () => {
  const index = indexLocalArt({
    '../cover-art/歌手甲/2022/山海.webp': 'a',
    '../cover-art/歌手甲/2023/山海.jpg': 'b',
    '../cover-art/歌手甲/2022/山海/1.png': 'c',
    '../cover-art/歌手甲/2022/山海.json': 'd',
  })
  expect(index.size).toBe(2)
  expect(index.get(releaseKey(record))).toBe('a')
  expect(index.get(releaseKey({ ...record, year: 2023 }))).toBe('b')
  expect(covers.get(releaseKey({ artist: '周杰伦', album: '七里香', year: 2004 }))).toBeTruthy()
})

it('不同曲目和专辑页共享同样的封套，曲序和曲名分开显示', () => {
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(
    <>
      <Card record={record} />
      <Card record={{ ...record, title: '尾声', recordingId: 'r2', songId: 's2', track: 2 }} />
      <AlbumArt album={album} />
    </>,
  )
  const art = Array.from(host.querySelectorAll('svg.sleeve'), (node) => node.outerHTML)
  expect(art).toHaveLength(3)
  expect(new Set(art).size).toBe(1)
  expect(art[0]).toContain('山海')
  expect(host.querySelector('img')).toBeNull()
  expect(Array.from(host.querySelectorAll('.card-text strong'), (node) => node.textContent)).toEqual([
    '序曲',
    '尾声',
  ])
  expect(Array.from(host.querySelectorAll('.card-foot span'), (node) => node.textContent)).toEqual([
    '#01 · 山海',
    '#02 · 山海',
  ])
})

it('发行名、艺人和年份独立匹配，保留首个有效映射，支持中文文件名', () => {
  const index = indexCovers([
    { ...record, file: '山海 1.jpg' },
    { ...record, file: 'second.svg' },
    { ...record, artist: '歌手乙', file: 'guest.jpg' },
    { ...record, year: 2023, file: 'reissue.webp' },
    { ...record, album: '地平线', file: 'next.avif' },
  ])
  expect(index.size).toBe(4)
  expect(index.get(releaseKey(album))).toBe(
    import.meta.env.BASE_URL + 'covers/' + encodeURIComponent('山海 1.jpg'),
  )
  expect(index.get(releaseKey({ ...record, artist: '歌手乙' }))).toMatch(/covers\/guest.jpg$/)
  expect(index.get(releaseKey({ ...record, year: 2023 }))).toMatch(/covers\/reissue.webp$/)
  expect(index.get(releaseKey({ ...record, album: '地平线' }))).toMatch(/covers\/next.avif$/)
  expect(releaseKey({ ...record, artist: 'A|B', album: 'C' })).not.toBe(
    releaseKey({ ...record, artist: 'A', album: 'B|C' }),
  )
})

it('不合法的发行信息、外部地址、路径和无关文件扩展名不可用作图片', () => {
  const badFiles = [
    'https://example.test/a.png',
    '//example.test/a.jpg',
    'data:image/svg+xml,example.svg',
    'D:\\tmp\\a.jpg',
    '../live.svg',
    'a/b.webp',
    'a%2Fb.jpg',
    'a%5Cb.png',
    'a.png?test=.svg',
    'a#b.png',
    'a.js',
    'a.png.html',
    null,
    1,
  ]
  expect(indexCovers(null).size).toBe(0)
  expect(
    indexCovers([
      undefined,
      { file: 'live.svg' },
      { ...record, year: '2022', file: 'test.png' },
      ...[null, 2, '', ' padded ', 'a\0b'].map((albumId) => ({ ...record, albumId, file: 'live.svg' })),
      ...badFiles.map((file) => ({ albumId: 'a1', file })),
      ...badFiles.map((file) => ({ ...record, file })),
    ]).size,
  ).toBe(0)
})

it('专辑 ID 映射优先于艺人、标题和年份，保留首个合法文件并允许更正标题', () => {
  const images = indexCovers([
    { ...record, file: 'original.webp' },
    { albumId: album.albumId, file: 'edition.webp' },
    { albumId: album.albumId, file: 'next.webp' },
  ])
  const albums = indexRecordingAlbums([album])
  expect(resolveCover(record, albums, images).cover).toMatch(/covers\/edition\.webp$/)
  expect(resolveCover(album, albums, images).cover).toMatch(/covers\/edition\.webp$/)
  const corrected = { ...album, title: '山海集' }
  const renamed = indexRecordingAlbums([corrected])
  const revised = { ...record, album: corrected.title }
  expect(resolveCover(revised, renamed, images).cover).toMatch(/edition\.webp$/)
  const unlisted = { ...record, recordingId: 'unlisted' }
  expect(resolveCover(unlisted, albums, images).cover).toMatch(/original\.webp$/)
})

it('合作曲目复用同一发行版的本地图片和备用插画，保留卡面的艺人署名', () => {
  const release = { ...album, title: '七里香', year: 2004, artist: '周杰伦' }
  const duet = { ...record, album: release.title, year: release.year, artist: '歌手甲与乙' }
  const albums = indexRecordingAlbums([release])
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(
    <ArtworkAlbums value={albums}>
      <Card record={duet} />
      <AlbumArt album={release} />
    </ArtworkAlbums>,
  )
  const images = Array.from(host.querySelectorAll('img'), (image) => image.src)
  expect(images).toHaveLength(2)
  expect(images[0]).toBe(images[1])
  const designs = Array.from(host.querySelectorAll('svg.sleeve'), (svg) => svg.outerHTML)
  expect(designs[0]).toBe(designs[1])
  expect(host.querySelector('.card-text span')?.textContent).toBe(duet.artist)
  const custom = indexCovers([
    { ...duet, file: 'duet.webp' },
    { ...duet, artist: release.artist, file: 'album.webp' },
  ])
  expect(resolveCover(duet, albums, custom).cover).toMatch(/duet\.webp$/)
})

it('不按名称猜测关联，不把选集、再版或多重归属套用于原录音', () => {
  const guest = { ...record, artist: '歌手丙' }
  const images = indexCovers([
    { albumId: album.albumId, file: 'fixed.webp' },
    { ...record, file: 'art.webp' },
  ])
  const albums = indexRecordingAlbums([album])
  for (const other of [
    { ...guest, recordingId: 'other' },
    { ...guest, album: '精选集' },
    { ...guest, year: guest.year + 1 },
  ]) {
    expect(resolveCover(other, albums, images)).toEqual({ key: releaseKey(other), cover: undefined })
  }
  const shared = indexRecordingAlbums([album, { ...album, albumId: 'a2' }])
  expect(resolveCover(guest, shared, images)).toEqual({ key: releaseKey(guest), cover: undefined })
})

it('黑胶封套与缩略图使用相同刻纹，不请求封面资源', () => {
  const release = { artist: '方大同', album: '橙月', year: 2008 }
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(
    <>
      <Artwork release={release} />
      <Artwork release={release} compact />
    </>,
  )
  const [normal, compact] = host.querySelectorAll('svg.sleeve')
  expect(normal.querySelectorAll('circle').length).toBeGreaterThanOrEqual(6)
  expect(normal.firstElementChild?.outerHTML).toEqual(compact.firstElementChild?.outerHTML)
  expect(compact.querySelector('text')).toBeNull()
  expect(host.querySelector('img')).toBeNull()
})

it('缩略图省略文字，现场版的整张专辑和录音可以共用本地 LIVE 图', () => {
  const release = { artist: '周杰伦', year: 2004, album: '2004无与伦比演唱会' }
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(
    <>
      <Artwork release={release} compact />
      <AlbumArt album={{ ...album, title: release.album, artist: release.artist, year: release.year }} />
    </>,
  )
  expect(host.querySelector('svg.sleeve text')).toBe(host.querySelector('.album-art svg.sleeve text'))
  const images = Array.from(host.querySelectorAll('img'))
  expect(images).toHaveLength(2)
  for (const img of images) expect(img.src).toMatch(/covers\/live\.svg$/)
})
