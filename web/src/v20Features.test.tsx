// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Artists } from './Artists'
import type { CatalogDirectory } from './catalogLoader'
import { Collection } from './Collection'
import { DetailOverlay } from './DetailOverlay'
import { History } from './History'
import type { Owned, Recording } from './library'
import { Melodies } from './Melodies'
import { update, useSession } from './session'

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('scrollTo', vi.fn())
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  update(useSession.getInitialState())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('歌手图鉴超过 30 首录音时按页懒加载避免并发拉取全部分片，并展示歌手完成度进度条', async () => {
  const rows: Recording[] = Array.from({ length: 45 }, (_, i) => ({
    recordingId: 'art-' + i,
    songId: 'song-' + i,
    title: '代表作 ' + i,
    artist: '高产乐队',
    album: '合辑',
    version: '录音室版',
    year: 2024,
    track: i + 1,
    themes: ['asia'],
  }))
  const entries = rows.map(({ recordingId, songId, artist, year, themes }) => ({
    recordingId,
    songId,
    artist,
    year,
    themes,
  }))
  const resolve = vi.fn(async (ids: string[]) => ids.map((id) => rows[Number(id.slice(4))]))
  const directory: CatalogDirectory = {
    entries,
    initial: [],
    albums: [],
    source: 'shards',
    shardCount: 2,
    resolve,
  }
  update({
    directory,
    owned: [{ recordingId: 'art-0', collectedAt: 1, favorite: false }],
    wishes: [],
    busy: false,
  })
  await act(async () => {
    root.render(<Artists mode="artists" show={vi.fn()} target={vi.fn()} />)
  })

  // 仅请求第 1 页前 30 条，不一次性拉取 45 条
  expect(resolve).toHaveBeenCalledTimes(1)
  expect(resolve.mock.calls[0][0]).toHaveLength(30)
  expect(host.querySelectorAll('.artist-track')).toHaveLength(30)

  const progress = host.querySelector<HTMLProgressElement>('progress[aria-label="高产乐队收集进度"]')
  expect(progress?.value).toBe(1)
  expect(progress?.max).toBe(45)

  // 翻至第 2 页仅请求剩余 15 条，且序号延续 31 起
  const nextBtn = host.querySelector<HTMLButtonElement>('[aria-label="歌手录音分页"] button:last-child')!
  await act(async () => nextBtn.click())
  expect(resolve).toHaveBeenCalledTimes(2)
  expect(resolve.mock.calls[1][0]).toHaveLength(15)
  expect(host.querySelectorAll('.artist-track')).toHaveLength(15)
  expect(host.querySelector('.artist-track span')?.textContent).toBe('31')
})

it('DetailOverlay 打开时聚焦关闭按钮，关闭落地后精准恢复焦点至原触发按钮', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const trigger = document.createElement('button')
  trigger.textContent = '触发卡'
  document.body.append(trigger)
  trigger.focus()
  expect(document.activeElement).toBe(trigger)
  try {
    act(() =>
      root.render(
        <DetailOverlay open title="卡片详情" close={vi.fn()}>
          <div>详情内容</div>
        </DetailOverlay>,
      ),
    )
    expect(document.activeElement).toBe(host.querySelector('.close'))

    act(() =>
      root.render(
        <DetailOverlay open={false} title="卡片详情" close={vi.fn()}>
          <div>详情内容</div>
        </DetailOverlay>,
      ),
    )
    expect(document.activeElement).toBe(trigger)
  } finally {
    trigger.remove()
  }
})

it('收藏图鉴与原创旋律支持全局 / 键快速聚焦搜索框，且收藏图鉴结果栏支持一键重置全部筛选', () => {
  const sample: Recording[] = Array.from({ length: 6 }, (_, i) => ({
    recordingId: 'c-' + i,
    songId: 'cs-' + i,
    title: '夜曲 ' + i,
    artist: '测试人',
    album: '精选',
    version: '录音室版',
    year: 2020 + i,
    track: i + 1,
    themes: i < 3 ? ['asia'] : ['global'],
    tier: i === 0 ? 'UR' : 'R',
  }))
  const owned = new Map<string, Owned>([
    ['c-0', { recordingId: 'c-0', collectedAt: 1, favorite: true, rarity: 'UR' }],
  ])
  update({ catalog: sample, owned: [...owned.values()], wishes: [], melodies: [] })

  act(() =>
    root.render(
      <Collection owned={owned} show={vi.fn()} explore={vi.fn()} melodiesMode={false} setMode={vi.fn()} />,
    ),
  )

  // 全局按 / 聚焦搜索输入框
  const searchInput = host.querySelector<HTMLInputElement>('input[type="search"]')!
  expect(document.activeElement).not.toBe(searchInput)
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', cancelable: true }))
  })
  expect(document.activeElement).toBe(searchInput)

  // 未筛选时不显示「重置筛选」胶囊
  expect(host.querySelector('.library-reset-pill')).toBeNull()

  // 叠加主题与稀有度筛选后展示「重置筛选」，点击后一次性恢复全部
  const urPill = host.querySelector<HTMLButtonElement>('[aria-label="按稀有度筛选录音"] [data-tier="UR"]')!
  act(() => urPill.click())
  expect(host.querySelectorAll('.catalog-item')).toHaveLength(1)
  const resetBtn = host.querySelector<HTMLButtonElement>('.library-reset-pill')!
  expect(resetBtn.textContent).toContain('重置筛选')
  act(() => resetBtn.click())
  expect(host.querySelectorAll('.catalog-item')).toHaveLength(6)
  expect(host.querySelector('.library-reset-pill')).toBeNull()

  // 原创旋律也支持按 / 聚焦搜索框
  act(() =>
    root.render(
      <Melodies
        melodies={[{ id: 1, seed: 9, rarity: 'N', collectedAt: 1, favorite: false }]}
        onFavorite={vi.fn()}
      />,
    ),
  )
  const melInput = host.querySelector<HTMLInputElement>('input[type="search"]')!
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', cancelable: true }))
  })
  expect(document.activeElement).toBe(melInput)
})

it('开包记录超 10 张大批次默认折叠至前 8 张并支持展开，筛选稀有度命中折叠项时自动展开', () => {
  const melodies = Array.from({ length: 12 }, (_, i) => ({
    id: i + 1,
    seed: 500 + i,
    rarity: i === 11 ? ('UR' as const) : ('N' as const),
    collectedAt: 100 + i,
    favorite: false,
  }))
  update({
    catalog: [],
    melodies,
    history: [
      {
        id: 'bulk-1',
        openedAt: 1000,
        label: '基础包',
        quantity: 12,
        xp: 31,
        cards: melodies.map((m) => ({ seed: m.seed, rarity: m.rarity })),
      },
    ],
  })

  act(() => root.render(<History show={vi.fn()} />))
  expect(host.querySelector('.history-card-count')?.textContent).toBe('12 张')
  expect(host.querySelectorAll('article li')).toHaveLength(8)

  const expandBtn = host.querySelector<HTMLButtonElement>('.history-expand-btn')!
  expect(expandBtn.textContent).toContain('展开其余 4 张')
  act(() => expandBtn.click())
  expect(host.querySelectorAll('article li')).toHaveLength(12)
  expect(expandBtn.textContent).toContain('收起部分卡片')

  // 收起后再按 UR 筛选，命中第 12 张折叠项时自动展开展示
  act(() => expandBtn.click())
  expect(host.querySelectorAll('article li')).toHaveLength(8)
  const select = host.querySelector<HTMLSelectElement>('select[aria-label="按稀有度筛选开包批次"]')!
  act(() => {
    select.value = 'UR'
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(host.querySelectorAll('article li')).toHaveLength(12)
})
