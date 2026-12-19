// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import data from '../public/catalog.json'
import { Details } from './Collection'
import { songLinks } from './Listening'
import { parseAlbums, parseCatalog, type Recording } from './library'
import { update } from './session'
import { songCount } from './themes'

const catalog = parseCatalog(data)
const albums = parseAlbums(data, catalog)
const studio = catalog.find((record) => record.recordingId === 'jay-sunny-day-studio')!
const live = catalog.find((record) => record.recordingId === 'jay-sunny-day-live-2004')!

it('精选库按歌曲计数，四个主题均衡，完整专辑严格按曲序收录且占一半', () => {
  const count = songCount(catalog)
  expect(count).toBeGreaterThanOrEqual(1200)
  expect(albums.length).toBeGreaterThanOrEqual(49)
  expect(catalog.every((r) => r.genre && r.region)).toBe(true)
  const targets = new Set(albums.flatMap((a) => a.recordingIds))
  expect(songCount(catalog.filter((r) => targets.has(r.recordingId)))).toBe(count / 2)
  for (const theme of ['mandarin', 'global', 'asia', 'scores'] as const) {
    expect(songCount(catalog.filter((r) => r.themes.includes(theme)))).toBe(count / 4)
  }
  const byId = new Map(catalog.map((r) => [r.recordingId, r]))
  for (const album of albums) {
    album.recordingIds.forEach((id, i) => {
      expect(byId.get(id)).toMatchObject({ album: album.title, track: i + 1, artist: album.artist })
    })
  }
  expect(targets.has(live.recordingId)).toBe(false)
  expect(targets.has(studio.recordingId)).toBe(true)
})

it('发布曲库中的每条录音均能定位到独立的单曲播放器', () => {
  expect(catalog.every((r) => !!songLinks(r).embed)).toBe(true)
  expect(new Set(catalog.map((r) => r.appleMusic?.slice(3))).size).toBe(catalog.length)
})

it('兼容无平台编号的老曲库，拒绝外部地址和非单曲编号', () => {
  const legacy = { ...studio, appleMusic: undefined }
  expect(songLinks(legacy).embed).toBeUndefined()
  expect(songLinks(legacy).external).toContain(encodeURIComponent('周杰伦 晴天 叶惠美'))
  expect(parseCatalog({ schemaVersion: 1, recordings: [legacy] })).toEqual([legacy])
  for (const ref of ['cn/0', 'us/1?x', '../test', 'https://invalid.example', 1, null]) {
    expect(() => parseCatalog({ schemaVersion: 1, recordings: [{ ...studio, appleMusic: ref }] })).toThrow()
  }
})

it('仅在点击时载入官方播放器，切换录音或关闭试听时移除旧播放器', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  update({ catalog, albums })
  function show(record: Recording, preview = false) {
    act(() =>
      root.render(
        <Details record={record} preview={preview} show={show} owned={new Map()} showAlbum={vi.fn()} />,
      ),
    )
  }
  const frame = () => host.querySelector('iframe')
  const toggle = () => act(() => host.querySelector<HTMLButtonElement>('.listen-tools button')!.click())
  try {
    show(studio)
    expect(frame()).toBeNull()
    toggle()
    expect(frame()?.src).toBe('https://embed.music.apple.com/cn/song/535824738?theme=dark')
    show(live)
    expect(frame()).toBeNull()
    expect(host.querySelector('.art-source')?.getAttribute('href')).toBe('https://music.apple.com/cn/song/535913714')
    expect(host.querySelector('.art-source')?.textContent).toContain('Apple Music')
    expect(host.querySelector('.listen-tools a')?.getAttribute('href')).toBe('https://music.apple.com/cn/song/535913714')
    show({ ...live, coverArt: 'release/7e9aceef-7d2c-46fc-a797-c7c806a0a0c1' })
    expect(host.querySelector('.art-source')?.getAttribute('href')).toBe(
      'https://musicbrainz.org/release/7e9aceef-7d2c-46fc-a797-c7c806a0a0c1',
    )
    show(live)
    toggle()
    expect(frame()?.src).toBe('https://embed.music.apple.com/cn/song/535913714?theme=dark')
    toggle()
    expect(frame()).toBeNull()
    show(studio, true)
    expect(frame()?.src).toBe(songLinks(studio).embed)
  } finally {
    act(() => root.unmount())
    update({ catalog: [], albums: [] })
    vi.unstubAllGlobals()
  }
})
