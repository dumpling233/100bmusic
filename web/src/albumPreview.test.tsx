// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import catalog from '../public/catalog.json'
import { albumPath } from './AlbumPreview'
import { Albums } from './Albums'
import { parseAlbums, parseCatalog } from './library'
import { getProgress } from './progress'
import { update } from './session'

const records = parseCatalog(catalog)
const albums = parseAlbums(catalog, records)
const jay = albums.find((a) => a.albumId === 'jay-ye-hui-mei-2003')!
const adele = albums.find((a) => a.albumId === 'adele-21-2011')!
const tracks = records.filter((r) => jay.recordingIds.includes(r.recordingId))

it('所有图鉴专辑都绑定官方发行版，地区与目标单曲一致', () => {
  const paths = albums.map((album) => {
    const songs = records.filter((r) => album.recordingIds.includes(r.recordingId))
    const path = albumPath(album, songs)
    expect(path).toMatch(/^[a-z]{2}\/album\/[1-9]\d+$/)
    expect(songs.every((r) => r.appleMusic?.startsWith(path!.slice(0, 3)))).toBe(true)
    return path
  })
  expect(new Set(paths).size).toBe(albums.length)
})

it('自动识别导入工具生成的专辑编号，拒绝混合地区、缺失编号和异常路径', () => {
  const imported = { ...jay, albumId: 'apple-535824731-2003' }
  const tw = tracks.map((t) => ({ ...t, appleMusic: 'tw/' + t.appleMusic!.slice(3) }))
  expect(albumPath(imported, tw)).toBe('tw/album/535824731')
  expect(albumPath(imported, [tracks[0], ...tw.slice(1)])).toBeUndefined()
  expect(albumPath(imported, [{ ...tracks[0], appleMusic: undefined }, ...tracks.slice(1)])).toBeUndefined()
  expect(albumPath({ ...imported, year: 2004 }, tracks)).toBeUndefined()
  expect(albumPath({ ...imported, albumId: 'apple-1/evil-2003' }, tracks)).toBeUndefined()
})

const host = document.createElement('div')
const dialog = HTMLDialogElement.prototype
const original = { showModal: dialog.showModal, close: dialog.close }
let root: ReturnType<typeof createRoot> | undefined

function render(album = jay) {
  if (!root) {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    dialog.showModal = vi.fn()
    dialog.close = vi.fn()
    document.body.append(host)
    root = createRoot(host)
    update({ catalog: records })
  }
  const progress = getProgress([album], new Map(), [])
  act(() =>
    root!.render(
      <Albums
        progress={progress}
        selected={album.albumId}
        select={vi.fn()}
        show={vi.fn()}
        explore={vi.fn()}
      />,
    ),
  )
}

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  host.remove()
  update({ catalog: [] })
  Object.assign(dialog, original)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const open = () => act(() => host.querySelector<HTMLButtonElement>('button.album-preview-link')!.click())
const frame = () => host.querySelector('iframe')

it('仅主动点击时联网，关闭和切换专辑均卸载播放器，保留收藏进度和曲目筛选', () => {
  render()
  const missing = host.querySelectorAll<HTMLButtonElement>('[aria-label="曲目筛选"] button')[1]
  act(() => missing.click())
  expect(frame()).toBeNull()
  open()
  expect(frame()?.src).toBe('https://embed.music.apple.com/cn/album/535824731?theme=dark')
  expect(host.querySelector<HTMLAnchorElement>('dialog a')?.href).toBe(
    'https://music.apple.com/cn/album/535824731',
  )
  act(() => host.querySelector<HTMLButtonElement>('dialog .close')!.click())
  expect(frame()).toBeNull()
  expect(missing.getAttribute('aria-pressed')).toBe('true')
  expect(host.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('0')
  open()
  const previous = frame()
  render(adele)
  expect(previous?.isConnected).toBe(false)
  expect(frame()).toBeNull()
  open()
  expect(frame()?.src).toBe('https://embed.music.apple.com/us/album/1544491232?theme=dark')
})

it('离线期间仅提供外链，联网时恢复已打开的播放器，未知发行版仅可搜索', () => {
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  render()
  open()
  expect(frame()).toBeNull()
  expect(host.querySelector('[role="status"]')?.textContent).toContain('当前离线')
  expect(host.querySelector('dialog a')).not.toBeNull()
  online.mockReturnValue(true)
  act(() => {
    window.dispatchEvent(new Event('online'))
  })
  expect(frame()).not.toBeNull()
  render({ ...jay, albumId: 'other', title: 'A & B' })
  expect(frame()).toBeNull()
  const href = host.querySelector<HTMLAnchorElement>('a.album-preview-link')!.href
  expect(href).toBe('https://music.apple.com/cn/search?term=' + encodeURIComponent('周杰伦 A & B'))
})
