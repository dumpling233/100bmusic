// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import catalog from '../public/catalog.json'
import { Card } from './Card'
import { coverThumbnail } from './covers'
import { loadLibrary, parseAlbums, parseCatalog } from './library'
import { openPack, update, useSession } from './session'
import { inTheme, packs, songCount } from './themes'

const records = parseCatalog(catalog)
const versions = records.filter((r) => r.songId === 'jay-sunny-day')

it('已发布的曲库可以被前端载入，晴天两版分别归属对应专辑', () => {
  expect(songCount(records)).toBeGreaterThanOrEqual(30)
  expect(songCount(versions)).toBe(1)
  expect(versions.find((r) => r.album === '叶惠美')?.version).toBe('录音室版')
  expect(versions.find((r) => r.version === '现场版')?.album).toBe('2004无与伦比演唱会')
  for (const pack of packs) {
    expect(records.some((r) => inTheme(r, pack.id))).toBe(true)
  }
})

it('封面与专辑曲序中的录音匹配，现场和录音室版本各自使用对应发行', () => {
  const byId = new Map(records.map((r) => [r.recordingId, r.coverArt]))
  expect(new Set(byId.values()).size).toBeGreaterThanOrEqual(147)
  expect(records.every((r) => coverThumbnail(r.coverArt))).toBe(true)
  for (const album of parseAlbums(catalog, records)) {
    expect(album.recordingIds.every((id) => byId.get(id) === album.coverArt)).toBe(true)
  }
  expect(new Set(versions.map((r) => r.coverArt)).size).toBe(2)
})

it('拒绝曲库中的任意图源、路径和查询参数，旧版无封面的录音仍可读', () => {
  const legacy = { ...records[0], coverArt: undefined }
  expect(parseCatalog({ schemaVersion: 1, recordings: [legacy] })).toEqual([legacy])
  expect(coverThumbnail(undefined)).toBeUndefined()
  const ref = records[0].coverArt!
  expect(coverThumbnail('release/faf326c3-22aa-4f5f-baf7-121d37a9fa66')).toBe(
    'https://coverartarchive.org/release/faf326c3-22aa-4f5f-baf7-121d37a9fa66/front-250',
  )
  for (const coverArt of [
    ref.toUpperCase(),
    'https://example.org',
    '../' + ref,
    'apple/Music115/../a.jpg',
    'apple/Music115/./a.jpg',
    'apple/Music115/a.gif',
    ref + '?x',
    1,
    null,
  ]) {
    expect(coverThumbnail(coverArt)).toBeUndefined()
    expect(() => parseCatalog({ schemaVersion: 1, recordings: [{ ...legacy, coverArt }] })).toThrow()
    expect(() => parseAlbums({ schemaVersion: 1, albums: [{ ...catalog.albums[0], coverArt }] }, records)).toThrow()
  }
})

it('封面优先按需加载远端图片，失败后保留原创封套和文字，换版本后恢复', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    const live = versions.find((r) => r.version === '现场版')!
    const studio = versions.find((r) => r.version === '录音室版')!
    act(() => root.render(<Card record={live} />))
    const remote = host.querySelector('img')!
    expect(remote.src).toBe('https://is1-ssl.mzstatic.com/image/thumb/' + live.coverArt!.slice(6) + '/300x300bb.jpg')
    expect(remote.getAttribute('loading')).toBe('lazy')
    expect(remote.getAttribute('referrerpolicy')).toBe('no-referrer')
    act(() => { remote.dispatchEvent(new Event('error')) })
    const image = host.querySelector('img')!
    expect(image.src).toMatch(/covers\/live\.svg$/)
    expect(image.hidden).toBe(false)
    act(() => {
      image.dispatchEvent(new Event('error'))
    })
    expect(image.hidden).toBe(true)
    expect(host.querySelector('svg.sleeve')).toBeTruthy()
    expect(host.textContent).toContain('晴天')
    const art = host.querySelector('svg.sleeve')!.innerHTML
    act(() => root.render(<Card record={studio} />))
    const next = host.querySelector('img')!
    expect(next.src).toBe(coverThumbnail(studio.coverArt))
    expect(next.dataset.loaded).toBeUndefined()
    act(() => { next.dispatchEvent(new Event('load')) })
    expect(next.dataset.loaded).toBe('true')
    act(() => { next.dispatchEvent(new Event('error')) })
    expect(host.querySelector('img')).toBeNull()
    expect(host.querySelector('svg.sleeve')!.innerHTML).not.toEqual(art)
    expect(host.textContent).toContain('叶惠美')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})

it('连续点击只开启一包，跨主题收齐时所有选中曲库录音各出现一次', async () => {
  const sample = (['mandarin', 'global', 'asia', 'scores'] as const).flatMap((theme) =>
    records.filter((r) => r.themes.includes(theme)).slice(0, 10),
  )
  const uniqueSample = [...new Map(sample.map((r) => [r.recordingId, r])).values()]
  update({ catalog: uniqueSample, theme: 'global', pack: 'theme' })
  const first = openPack(10)
  expect(useSession.getState().busy).toBe(true)
  await Promise.all([first, openPack(10)])
  const seen = [...useSession.getState().batch]
  expect(seen).toHaveLength(3)
  expect(await loadLibrary()).toHaveLength(3)
  update({ theme: 'all' })
  while (seen.length < uniqueSample.length) {
    update({ batch: [] })
    await openPack(0)
    const { batch } = useSession.getState()
    expect(batch).toHaveLength(Math.min(3, uniqueSample.length - seen.length))
    seen.push(...batch)
  }
  expect(new Set(seen.map((r) => ('record' in r ? r.record.recordingId : null))).size).toBe(uniqueSample.length)
  expect(seen.every((r) => 'record' in r)).toBe(true)
  update({ batch: [] })
  await openPack(0)
  expect(useSession.getState().batch).toEqual([])
  expect(useSession.getState().error).toContain('已集齐')
})
