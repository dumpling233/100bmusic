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
  update({ catalog: [] })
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
