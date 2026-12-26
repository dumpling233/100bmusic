// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import data from '../public/catalog.json'
import { Details } from './Collection'
import { DetailOverlay } from './DetailOverlay'
import { songLinks } from './Listening'
import { parseAlbums, parseCatalog, type Recording } from './library'
import { update } from './session'
import { songCount } from './themes'

const catalog = parseCatalog(data)
const albums = parseAlbums(data, catalog)
const studio = catalog.find((record) => record.recordingId === 'jay-sunny-day-studio')!
const live = catalog.find((record) => record.recordingId === 'jay-sunny-day-live-2004')!

it('精选库按歌曲计数，四大主题均达标，完整专辑严格按曲序收录', () => {
  const count = songCount(catalog)
  expect(count).toBeGreaterThanOrEqual(1200)
  expect(albums.length).toBeGreaterThanOrEqual(49)
  expect(catalog.every((r) => r.genre && r.region)).toBe(true)
  const targets = new Set(albums.flatMap((a) => a.recordingIds))
  expect(songCount(catalog.filter((r) => targets.has(r.recordingId)))).toBeGreaterThanOrEqual(600)
  for (const theme of ['mandarin', 'global', 'asia', 'scores'] as const) {
    expect(songCount(catalog.filter((r) => r.themes.includes(theme)))).toBeGreaterThanOrEqual(300)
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

it('详情弹窗直接展示音乐封面和嵌入式播放器，弹窗内切换版本复用同一 iframe，关闭详情立即卸载播放器停止播放', () => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  update({ catalog, albums })
  const owned = new Map([[studio.recordingId, { recordingId: studio.recordingId, collectedAt: 1, favorite: false }]])
  function renderSheet(open: boolean, record: Recording, preview = false) {
    act(() =>
      root.render(
        <DetailOverlay open={open} title="卡片详情" close={vi.fn()}>
          <Details
            record={record}
            active={open}
            preview={preview}
            show={(next) => renderSheet(true, next, preview)}
            owned={owned}
            showAlbum={vi.fn()}
          />
        </DetailOverlay>,
      ),
    )
  }
  const frame = () => host.querySelector('iframe')
  try {
    renderSheet(true, studio)
    // 左上角只展示纯音乐封面，不再渲染整张迷你卡片。
    expect(host.querySelector('.detail-cover .release-art')).toBeTruthy()
    expect(host.querySelector('.detail-card, .detail-cover .music-card')).toBeNull()
    const firstFrame = frame()
    expect(firstFrame?.src).toBe('https://embed.music.apple.com/cn/song/535824738?theme=dark')
    expect(host.querySelector('.listen-tools')).toBeNull()
    expect(host.textContent).not.toContain('关闭试听')
    const row = host.querySelector('.record-actions')!
    expect(row.querySelector('.heart')).toBeTruthy()
    expect(row.querySelector('.add-song')).toBeTruthy()
    expect(row.querySelector('.apple-link')?.getAttribute('href')).toBe('https://music.apple.com/cn/song/535824738')

    // 弹窗打开状态下切换版本复用同一 iframe 节点并切换曲目地址。
    renderSheet(true, live)
    expect(frame()).toBe(firstFrame)
    expect(frame()?.src).toBe('https://embed.music.apple.com/cn/song/535913714?theme=dark')
    expect(host.querySelector('.art-source')?.getAttribute('href')).toBe('https://music.apple.com/cn/song/535913714')
    expect(host.querySelector('.art-source')?.textContent).toContain('Apple Music')
    expect(host.querySelector('.record-actions .apple-link')?.getAttribute('href')).toBe(
      'https://music.apple.com/cn/song/535913714',
    )

    // 关闭详情瞬间立即卸载 iframe 停止音频，同时弹窗仍播放平滑关闭过渡。
    renderSheet(false, live)
    expect(host.querySelector('.detail-overlay')?.getAttribute('data-state')).toBe('closing')
    expect(frame()).toBeNull()
    act(() => {
      vi.advanceTimersByTime(250)
    })
    expect(host.querySelector('.detail-overlay')).toBeNull()

    renderSheet(true, { ...live, coverArt: 'release/7e9aceef-7d2c-46fc-a797-c7c806a0a0c1' })
    expect(host.querySelector('.art-source')?.getAttribute('href')).toBe(
      'https://musicbrainz.org/release/7e9aceef-7d2c-46fc-a797-c7c806a0a0c1',
    )

    renderSheet(true, { ...studio, appleMusic: undefined })
    expect(frame()).toBeNull()
    expect(host.querySelector('.record-actions .apple-link')?.textContent).toContain('搜 Apple Music')
  } finally {
    act(() => root.unmount())
    host.remove()
    update({ catalog: [], albums: [] })
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})

it('增强版歌曲详情展示音乐规格胶囊、可点击目标专辑与歌手/分类跳转，并附带音乐背景注记', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  update({ catalog, albums })
  const owned = new Map([[studio.recordingId, { recordingId: studio.recordingId, collectedAt: 1, favorite: false }]])
  const showAlbum = vi.fn()
  const showArtist = vi.fn()
  const showTopic = vi.fn()
  try {
    act(() =>
      root.render(
        <Details
          record={studio}
          owned={owned}
          show={vi.fn()}
          showAlbum={showAlbum}
          showArtist={showArtist}
          showTopic={showTopic}
        />,
      ),
    )

    // 音乐元数据胶囊：年份 / 曲序 / 版本 / 可点地区·流派
    const chips = host.querySelector('.detail-chips')!
    expect(chips.textContent).toContain(`${studio.year} 年`)
    expect(chips.textContent).toContain(`#${String(studio.track).padStart(2, '0')}`)
    expect(chips.textContent).toContain(studio.version)

    // 专辑行对目标专辑直接可跳转专辑详情
    const albumBtn = host.querySelector<HTMLButtonElement>('.detail-album-link')!
    expect(albumBtn.textContent).toContain(studio.album)
    act(() => albumBtn.click())
    expect(showAlbum).toHaveBeenCalledWith('jay-ye-hui-mei-2003')

    // 歌手与地区·流派链接直达对应模块
    act(() => host.querySelector<HTMLButtonElement>('.detail-artist-link')!.click())
    expect(showArtist).toHaveBeenCalledWith(studio.artist)
    act(() => host.querySelector<HTMLButtonElement>('.detail-topic-link')!.click())
    expect(showTopic).toHaveBeenCalledWith({ region: studio.region, genre: studio.genre })

    // 音乐背景/流派注记来自 musicEditorial
    const editorial = host.querySelector('.detail-editorial')!
    expect(editorial.textContent).toContain('叶惠美')
    expect(editorial.textContent!.length).toBeGreaterThan(24)

    // 切换至非目标专辑现场版时，专辑行提供搜索链接且注记更新为现场/歌手背景
    act(() =>
      root.render(
        <Details
          record={live}
          owned={owned}
          show={vi.fn()}
          showAlbum={showAlbum}
          showArtist={showArtist}
          showTopic={showTopic}
        />,
      ),
    )
    expect(host.querySelector('.detail-album-link')).toBeNull()
    expect(host.querySelector('.detail-album-search')?.getAttribute('href')).toContain(encodeURIComponent(live.album))
    expect(host.querySelector('.detail-editorial')?.textContent).toContain('现场')
  } finally {
    act(() => root.unmount())
    host.remove()
    update({ catalog: [], albums: [] })
    vi.unstubAllGlobals()
  }
})
