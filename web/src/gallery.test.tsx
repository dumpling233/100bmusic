// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Albums } from './Albums'
import { Collection } from './Collection'
import type { Album, Owned, Recording } from './library'
import { getProgress } from './progress'
import { update } from './session'

const records: Recording[] = Array.from({ length: 41 }, (_, i) => ({
  songId: 'song-' + i,
  recordingId: 'record-' + i,
  title: i === 40 ? 'Winter’s Sun' : '第' + (i + 1) + '首',
  artist: 'Test Band',
  album: '晨光',
  year: 2020,
  track: i + 1,
  version: '录音室版',
  themes: i === 40 ? ['asia'] : ['global'],
}))
const owned = new Map<string, Owned>([
  ['record-0', { recordingId: 'record-0', collectedAt: 1, favorite: true, rarity: 'SSR' }],
])
let host: HTMLDivElement
let root: ReturnType<typeof createRoot>
const show = vi.fn()

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  update({ catalog: records })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  update({ catalog: [], albums: [], wishes: [] })
  show.mockClear()
  vi.unstubAllGlobals()
})

function renderCollection() {
  act(() =>
    root.render(
      <Collection owned={owned} show={show} explore={vi.fn()} melodiesMode={false} setMode={vi.fn()} />,
    ),
  )
}
function choose(label: string, value: string) {
  const select = host.querySelector<HTMLSelectElement>('select[aria-label="' + label + '"]')!
  act(() => {
    select.value = value
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
const cards = () => host.querySelectorAll<HTMLButtonElement>('.catalog-item')
const range = () => host.querySelector('[role="status"]')!.textContent

it('每页只渲染 20 张卡，支持跳页、末页边界和筛选后回到第一页', () => {
  renderCollection()
  const [prev, next] = host.querySelectorAll<HTMLButtonElement>('.record-pages button')
  expect(prev.disabled).toBe(true)
  expect(cards()).toHaveLength(20)
  expect(cards()[0].ariaLabel).toContain('SSR 喜欢')
  act(() => next.click())
  expect(range()).toContain('21–40')
  expect(document.activeElement).toBe(host.querySelector('.record-range'))
  choose('跳转至录音页', '3')
  expect(cards()).toHaveLength(1)
  expect(next.disabled).toBe(true)
  act(() => cards()[0].click())
  expect(show).toHaveBeenCalledWith(records[40])
  choose('按主题筛选', '2')
  expect(range()).toContain('1–20')
  expect(range()).toContain('共 40 张')
  act(() => {
    host.querySelector<HTMLButtonElement>('[aria-label="按稀有度筛选录音"] [data-tier="SSR"]')!.click()
  })
  expect(cards()).toHaveLength(1)
  expect(host.querySelector('.record-pages')).toBeNull()
})

it('跨曲名、艺人、专辑和年份检索全部分页，清空搜索后回到第一页', () => {
  renderCollection()
  choose('跳转至录音页', '2')
  const input = host.querySelector('input')!
  act(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    set.call(input, "２０２０   BAND 晨光 winter's")
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(cards()).toHaveLength(1)
  expect(cards()[0].ariaLabel).toContain('Winter’s Sun')
  act(() => host.querySelector<HTMLButtonElement>('[aria-label="清空搜索"]')!.click())
  expect(range()).toContain('1–20')
  choose('跳转至录音页', '3')
  act(() => update({ catalog: records.slice(0, 40) }))
  expect(range()).toContain('21–40')
})

it('专辑目录标记自选资格，切换后与横向选项和曲目列表保持一致', () => {
  const albums: Album[] = Array.from({ length: 3 }, (_, i) => ({
    albumId: 'album-' + i,
    title: '专辑' + i,
    artist: 'Test Band',
    year: 2020,
    trackCount: 4,
    recordingIds: records.slice(4 * i, 4 * i + 4).map((r) => r.recordingId),
  }))
  const selected = albums[2]
  const collected = selected.recordingIds.slice(0, 3).map((recordingId) => ({
    recordingId,
    collectedAt: 1,
    favorite: false,
  }))
  const progress = getProgress(albums, new Map(collected.map((c) => [c.recordingId, c])), [
    { albumId: selected.albumId, unlockedAt: 1 },
  ])
  const select = vi.fn()
  const render = (id: string) =>
    act(() =>
      root.render(
        <Albums progress={progress} select={select} selected={id} show={show} explore={vi.fn()} />,
      ),
    )
  render('')
  expect(host.querySelector('option[value="album-2"]')?.textContent).toContain('3/4 可自选')
  choose('专辑目录', selected.albumId)
  expect(select).toHaveBeenCalledWith(selected.albumId)
  render(selected.albumId)
  expect(host.querySelector('.album-switch [aria-pressed="true"]')?.textContent).toContain(selected.title)
  expect(host.querySelector('.track-panel')?.textContent).toContain('第12首')
  expect(host.querySelector('.album-summary')?.textContent).toContain('自选 1 张')
})

it('支持卡片墙与歌单列表双视图切换，并可按地区与流派快速筛选及点击歌手/专辑/分类跳转', () => {
  const rich: Recording[] = [
    {
      songId: 's-cn',
      recordingId: 'r-cn',
      title: '稻香',
      artist: '周杰伦',
      album: '魔杰座',
      year: 2008,
      track: 11,
      version: '录音室版',
      themes: ['mandarin'],
      region: '华语',
      genre: '流行',
      tier: 'UR',
    },
    {
      songId: 's-jp',
      recordingId: 'r-jp',
      title: 'First Love',
      artist: '宇多田光',
      album: 'First Love',
      year: 1999,
      track: 3,
      version: '录音室版',
      themes: ['asia'],
      region: '日本',
      genre: '节奏布鲁斯',
      tier: 'SEC',
    },
  ]
  const richAlbums: Album[] = [
    {
      albumId: 'jay-capricorn',
      title: '魔杰座',
      artist: '周杰伦',
      year: 2008,
      trackCount: 1,
      recordingIds: ['r-cn'],
    },
  ]
  const richOwned = new Map<string, Owned>([
    ['r-cn', { recordingId: 'r-cn', collectedAt: 10, favorite: true, rarity: 'UR' }],
  ])
  update({ catalog: rich, albums: richAlbums, wishes: [{ recordingId: 'r-jp', addedAt: 5 }] })
  const showArtist = vi.fn()
  const showAlbum = vi.fn()
  const showTopic = vi.fn()

  act(() =>
    root.render(
      <Collection
        owned={richOwned}
        show={show}
        showArtist={showArtist}
        showAlbum={showAlbum}
        showTopic={showTopic}
        explore={vi.fn()}
        melodiesMode={false}
        setMode={vi.fn()}
      />,
    ),
  )

  // 默认卡片墙
  expect(host.querySelector('.catalog-grid')).toBeTruthy()
  expect(host.querySelector('.song-list')).toBeNull()

  // 切换到歌单列表视图
  const listBtn = host.querySelectorAll<HTMLButtonElement>('[aria-label="展示模式"] button')[1]
  act(() => listBtn.click())
  expect(host.querySelector('.catalog-grid')).toBeNull()
  expect(host.querySelectorAll('.song-row')).toHaveLength(2)

  // 列表行展示稀有度、收藏/心愿标识，且歌手/专辑/分类均可直达
  expect(host.querySelector('.song-row .song-row-tier')?.textContent).toBe('UR')
  expect(host.querySelector('.song-row .song-row-fav')).toBeTruthy()
  expect(host.querySelector('.song-row-badge.is-wish')).toBeTruthy()

  act(() => host.querySelector<HTMLButtonElement>('.song-row-artist')!.click())
  expect(showArtist).toHaveBeenCalledWith('周杰伦')
  act(() => host.querySelector<HTMLButtonElement>('.song-row-album')!.click())
  expect(showAlbum).toHaveBeenCalledWith('jay-capricorn')
  act(() => host.querySelector<HTMLButtonElement>('.song-row-cat-pill')!.click())
  expect(showTopic).toHaveBeenCalledWith({ region: '华语', genre: '流行' })

  // 点击曲目标题打开详情弹窗
  act(() => host.querySelector<HTMLButtonElement>('.song-row-title')!.click())
  expect(show).toHaveBeenCalledWith(rich[0])

  // 直接按地区与流派快速筛选，并可一键重置
  choose('按地区筛选', '日本')
  expect(host.querySelectorAll('.song-row')).toHaveLength(1)
  expect(host.querySelector('.song-row-title')?.textContent).toBe('First Love')
  choose('按流派筛选', '节奏布鲁斯')
  expect(host.querySelectorAll('.song-row')).toHaveLength(1)
  // 收起态应展示生效的地区与流派筛选芯片并支持单项移除
  expect(host.querySelector('.gallery-applied')?.textContent).toContain('地区: 日本')
  expect(host.querySelector('.gallery-applied')?.textContent).toContain('流派: 节奏布鲁斯')
  act(() => host.querySelector<HTMLButtonElement>('[aria-label="移除地区: 日本"]')!.click())
  expect(host.querySelectorAll('.song-row')).toHaveLength(1)
  act(() => host.querySelector<HTMLButtonElement>('.library-reset-pill')!.click())
  expect(host.querySelectorAll('.song-row')).toHaveLength(2)

  // 未传外部导航回调时，列表行点击歌手/专辑/分类自动降级为页内检索与筛选
  act(() =>
    root.render(
      <Collection
        owned={richOwned}
        show={show}
        explore={vi.fn()}
        melodiesMode={false}
        setMode={vi.fn()}
      />,
    ),
  )
  act(() => host.querySelector<HTMLButtonElement>('.song-row-cat-pill')!.click())
  expect(host.querySelectorAll('.song-row')).toHaveLength(1)
  expect(host.querySelector('.song-row-title')?.textContent).toBe('稻香')
})
