// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import catalog from '../public/catalog.json'
import { Albums } from './Albums'
import { collect, loadLibrary, loadRewards, parseAlbums, parseCatalog, type Owned } from './library'
import { getProgress } from './progress'
import { update } from './session'
import { songCount } from './themes'

const records = parseCatalog(catalog)
const albums = parseAlbums(catalog, records)
const jay = albums.find((a) => a.albumId === 'jay-ye-hui-mei-2003')!
const iu = albums.find((a) => a.albumId === 'iu-palette-2017')!

it('两张目标专辑按曲序匹配指定录音，同曲现场版不会增加整专收集进度', () => {
  expect(jay.trackCount).toBe(11)
  expect(iu.trackCount).toBe(10)
  for (const album of [jay, iu]) {
    album.recordingIds.forEach((recordingId, index) => {
      expect(records.find((r) => r.recordingId === recordingId)).toMatchObject({
        track: index + 1,
        album: album.title,
        version: '录音室版',
      })
    })
  }
  const ids = new Set(albums.flatMap((a) => a.recordingIds))
  expect(songCount(records.filter((r) => ids.has(r.recordingId)))).toBeGreaterThanOrEqual(600)
  const owned = new Map<string, Owned>()
  for (const recordingId of [
    ...jay.recordingIds.filter((id) => id !== 'jay-sunny-day-studio'),
    'jay-sunny-day-live-2004',
  ]) {
    owned.set(recordingId, { recordingId, collectedAt: 1, favorite: false })
  }
  expect(getProgress([jay], owned, [{ albumId: jay.albumId, unlockedAt: 1 }])[0]).toMatchObject({
    count: 10,
    complete: false,
    missing: ['jay-sunny-day-studio'],
    canChoose: true,
  })
})

it('在可自选筛选内允许稍后再选，确认后保留成功弹窗和原专辑，不再提供第二次机会', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const selected = iu.recordingIds[8]
  const button = (name: string) =>
    Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes(name))!
  const click = (name: string) => act(() => button(name).click())
  const render = async () => {
    const owned = new Map((await loadLibrary()).map((o) => [o.recordingId, o]))
    const progress = getProgress(albums, owned, await loadRewards())
    act(() =>
      root.render(
        <Albums
          progress={progress}
          selected={iu.albumId}
          select={vi.fn()}
          explore={vi.fn()}
          show={vi.fn()}
        />,
      ),
    )
  }
  const modal = HTMLDialogElement.prototype
  const original = { showModal: modal.showModal, close: modal.close }
  modal.showModal = vi.fn()
  modal.close = vi.fn()
  try {
    update({ catalog: records, albums, sound: false })
    const first = records.filter((r) => iu.recordingIds.slice(0, 7).includes(r.recordingId))
    await collect(first, 'all', 7, albums)
    await render()
    act(() => host.querySelector<HTMLButtonElement>('.album-filter-pill.is-choose')!.click())
    click('未收集 3')
    click('自选 1 张')
    expect(host.querySelectorAll('.pick-tracks button')).toHaveLength(3)
    click('稍后再选')
    expect(host.querySelectorAll('.track-row')).toHaveLength(3)
    expect(host.querySelector('.album-filter-pill.is-choose')?.getAttribute('aria-pressed')).toBe('true')
    expect((await loadRewards())[0].claimedRecordingId).toBeUndefined()
    click('自选 1 张')
    act(() => host.querySelectorAll<HTMLButtonElement>('.pick-tracks button')[1].click())
    await act(async () => {
      button('确认收下').click()
      await vi.waitFor(async () => expect((await loadRewards())[0].claimedRecordingId).toBe(selected))
    })
    await render()
    expect(host.querySelector('dialog')?.textContent).toContain('已收入图鉴')
    click('返回专辑')
    expect(host.querySelector('dialog')).toBeNull()
    expect(host.querySelector('.album-title h2')?.textContent).toBe(iu.title)
    expect(host.querySelector('.album-filter-pill[aria-pressed=true]')?.textContent).toContain('全部')
    expect(host.querySelectorAll('.track-row')).toHaveLength(10)
    expect(host.textContent).toContain('自选获得')
    expect(button('自选 1 张')).toBeUndefined()
    click('未收集 2')
    expect(host.querySelectorAll('.track-row')).toHaveLength(2)
  } finally {
    act(() => root.unmount())
    Object.assign(modal, original)
    vi.unstubAllGlobals()
  }
})

it('展示策展专辑介绍导聆、可点歌手/地区/风格跳转、代表曲目直达与已收集稀有度徽标', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const show = vi.fn()
  const showArtist = vi.fn()
  const showTopic = vi.fn()
  const owned = new Map<string, Owned>([
    [jay.recordingIds[0], { recordingId: jay.recordingIds[0], collectedAt: 1, favorite: false, rarity: 'SP' }],
  ])
  const progress = getProgress([jay, iu], owned, [])
  try {
    update({ catalog: records, albums, sound: false })
    act(() =>
      root.render(
        <Albums
          progress={progress}
          owned={owned}
          selected={jay.albumId}
          select={vi.fn()}
          explore={vi.fn()}
          show={show}
          showArtist={showArtist}
          showTopic={showTopic}
        />,
      ),
    )

    // 专辑介绍导聆卡展示官方策展中文导聆
    const editorial = host.querySelector('[aria-label="专辑介绍"]')!
    expect(editorial.textContent).toContain('典藏导聆')
    expect(editorial.textContent).toContain('以母亲之名加冕的华语美学全盛杰作')
    expect(editorial.textContent).toContain('编曲与听感')
    expect(editorial.textContent).toContain('时代与影响')

    // 支持收起和重新展开详评
    const toggle = host.querySelector<HTMLButtonElement>('.album-editorial-toggle')!
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    act(() => toggle.click())
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(host.querySelector('.album-editorial-body')).toBeNull()
    act(() => toggle.click())
    expect(host.querySelector('.album-editorial-body')).not.toBeNull()

    // 点击歌手名直达歌手主页
    const artistBtn = host.querySelector<HTMLButtonElement>('.album-artist-link')!
    expect(artistBtn.textContent).toContain('周杰伦')
    act(() => artistBtn.click())
    expect(showArtist).toHaveBeenCalledWith('周杰伦')

    // 点击地区 / 流派胶囊直达分类页
    const metaLinks = [...host.querySelectorAll<HTMLButtonElement>('.album-meta-pill.is-link')]
    expect(metaLinks.map((b) => b.textContent)).toEqual(['中国台湾', '流行'])
    act(() => metaLinks[0].click())
    expect(showTopic).toHaveBeenCalledWith({ region: '中国台湾' })
    act(() => metaLinks[1].click())
    expect(showTopic).toHaveBeenCalledWith({ genre: '流行' })

    // 点击代表曲目胶囊直达对应录音详情
    const sunnyPill = [...host.querySelectorAll<HTMLButtonElement>('.album-key-pill.is-playable')].find(
      (b) => b.textContent === '晴天',
    )!
    expect(sunnyPill).toBeTruthy()
    act(() => sunnyPill.click())
    expect(show).toHaveBeenCalledWith(expect.objectContaining({ recordingId: 'jay-sunny-day-studio' }))

    // 已收集曲目展示稀有度徽标，未收集曲目不展示
    const rows = [...host.querySelectorAll('.track-row')]
    expect(rows[0].querySelector('.track-rarity')?.textContent).toBe('SP')
    expect(rows[1].querySelector('.track-rarity')).toBeNull()
  } finally {
    act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})

it('支持地区与风格快速筛选、即时搜索、视觉专辑墙展开选专与一键重置筛选', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const progress = getProgress(albums, new Map(), [])
  let selected = jay.albumId
  const select = vi.fn((id: string) => {
    selected = id
    render()
  })
  const render = () =>
    act(() =>
      root.render(
        <Albums
          progress={progress}
          selected={selected}
          select={select}
          explore={vi.fn()}
          show={vi.fn()}
        />,
      ),
    )

  try {
    update({ catalog: records, albums, sound: false })
    render()

    // 地区与风格快筛条展示真实目录分布
    const regionStrip = host.querySelector('[aria-label="按地区筛选专辑"]')!
    const genreStrip = host.querySelector('[aria-label="按风格筛选专辑"]')!
    expect(regionStrip.textContent).toContain('中国台湾')
    expect(regionStrip.textContent).toContain('日本')
    expect(genreStrip.textContent).toContain('流行')
    expect(genreStrip.textContent).toContain('摇滚')

    // 点击「日本」地区筛选后，仅保留日本专辑并自动切换
    const jpBtn = [...regionStrip.querySelectorAll<HTMLButtonElement>('.album-facet-pill')].find((b) =>
      b.textContent?.includes('日本'),
    )!
    act(() => jpBtn.click())
    const jpCount = host.querySelectorAll('.album-switch button').length
    expect(jpCount).toBeGreaterThan(0)
    expect(jpCount).toBeLessThan(albums.length)
    expect(select).toHaveBeenCalled()

    // 一键重置恢复全部 49 张专辑
    const resetBtn = host.querySelector<HTMLButtonElement>('.album-filter-reset')!
    act(() => resetBtn.click())
    expect(host.querySelectorAll('.album-switch button')).toHaveLength(albums.length)

    // 即时搜索定位专辑，清空后恢复全部
    const searchInput = host.querySelector<HTMLInputElement>('input[aria-label="搜索专辑、歌手或流派"]')!
    act(() => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      set.call(searchInput, '周杰伦')
      searchInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const jayMatches = host.querySelectorAll('.album-switch button').length
    expect(jayMatches).toBeGreaterThan(0)
    expect(jayMatches).toBeLessThan(albums.length)
    act(() => host.querySelector<HTMLButtonElement>('[aria-label="清空专辑筛选搜索"]')!.click())
    expect(host.querySelectorAll('.album-switch button')).toHaveLength(albums.length)

    // 展开视觉专辑墙并点击 Palette 切换且收起专辑墙
    const wallToggle = host.querySelector<HTMLButtonElement>('.album-wall-toggle')!
    act(() => wallToggle.click())
    const wallCards = [...host.querySelectorAll<HTMLButtonElement>('.album-wall-card')]
    expect(wallCards).toHaveLength(albums.length)
    const paletteCard = wallCards.find((c) => c.textContent?.includes(iu.title))!
    expect(paletteCard).toBeTruthy()
    act(() => paletteCard.click())
    expect(select).toHaveBeenCalledWith(iu.albumId)
    expect(host.querySelector('.album-wall')).toBeNull()
    expect(host.querySelector('.album-title h2')?.textContent).toBe(iu.title)
  } finally {
    act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
