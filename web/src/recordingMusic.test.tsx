// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Collection } from './Collection'
import * as storage from './library'
import { update, useSession } from './session'

const entries: storage.RecordingIndex[] = Array.from({ length: 26 }, (_, i) => ({
  recordingId: 'r' + i, songId: 's' + (i === 24 ? 0 : i), artist: '乐队', themes: ['asia'], year: 1990 + i,
}))
const catalog: storage.Recording[] = entries.map((entry, i) => ({
  ...entry, title: '曲目' + i, album: '城市', version: i === 24 ? '现场版' : '录音室版', track: i + 1,
}))
const owned: storage.Owned[] = entries
  .map(({ recordingId }, i) => ({ recordingId, collectedAt: i + 1, favorite: i === 24 }))
  .filter(({ recordingId }) => !['r2', 'r25'].includes(recordingId))
const list = { id: 'p1', name: '远行', createdAt: 1, items: [] }
const host = document.createElement('div')
const dialog = HTMLDialogElement.prototype
const original = { showModal: dialog.showModal, close: dialog.close }
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  dialog.showModal = function () { this.open = true }
  dialog.close = function () { this.open = false }
  document.body.append(host)
  root = createRoot(host)
  update({ catalog, playlists: [list] })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  Object.assign(dialog, original)
  update(useSession.getInitialState())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const render = (rows = owned) => act(async () => {
  update({ owned: rows })
  root.render(
    <Collection
      owned={new Map(rows.map((row) => [row.recordingId, row]))}
      show={vi.fn()} explore={vi.fn()} melodiesMode={false} setMode={vi.fn()}
    />,
  )
})
const click = (selector: string) => act(async () => document.querySelector<HTMLButtonElement>(selector)!.click())
const choose = (label: string, value: string) => act(async () => {
  const select = host.querySelector<HTMLSelectElement>('select[aria-label="' + label + '"]')!
  select.value = value
  select.dispatchEvent(new Event('change', { bubbles: true }))
})
const scope = () => host.querySelector('.library-music')?.getAttribute('aria-label')
const submit = () => click('.mix-batch .mix-destinations button')
const queryInput = () => host.querySelector<HTMLInputElement>('input[type="search"]')!
const searchFor = (value: string) => act(async () => {
  const input = queryInput()
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
})

it('收起筛选后保留条件，逐项移除只清除对应项，并回到第一页及筛选入口', async () => {
  await render(owned.map((row) => ({ ...row, rarity: 'SR' })))
  const toggle = host.querySelector<HTMLButtonElement>('[aria-label="筛选与排序"]')!
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  const sections = toggle.getAttribute('aria-controls')!.split(' ').map((id) => document.getElementById(id))
  expect(sections).toEqual([host.querySelector('.library-selects'), host.querySelector('.tier-pills')])
  await searchFor('城市')
  await click('[aria-label="收藏筛选"] button:nth-child(2)')
  await click('.gallery-filter-toggle')
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  await choose('按主题筛选', '3')
  await choose('排序方式', 'year-asc')
  await click('.tier-pill[data-tier="SR"]')
  expect(toggle.querySelector('b')?.textContent).toBe('3')
  await click('.gallery-filter-toggle')
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(host.querySelectorAll('.gallery-applied button')).toHaveLength(3)
  await choose('跳转至录音页', '2')
  expect(host.querySelectorAll('.catalog-item')).toHaveLength(4)
  await click('[aria-label="移除SR"]')
  expect(host.querySelectorAll('.catalog-item')).toHaveLength(20)
  expect(host.querySelector('.catalog-item')?.ariaLabel).toContain('曲目0')
  expect(document.activeElement).toBe(toggle)
  expect(queryInput().value).toBe('城市')
  expect(host.querySelector('.tier-all')?.getAttribute('aria-pressed')).toBe('true')
  expect(host.querySelector('.gallery-applied')?.textContent).toContain('日韩流行')
  expect(host.querySelector('.gallery-applied')?.textContent).toContain('年份由旧到新')
  expect(scope()).toBe('录音，已收集 24 首')
  await click('.library-reset-pill')
  expect(host.querySelector('.gallery-applied')).toBeNull()
  expect(queryInput().value).toBe('')
  expect(host.querySelector('.record-range')?.textContent).toContain('共 26 张')
})

it('本期上新内没有匹配时可退回全库，保留搜索词与排序，恢复准确的保存范围', async () => {
  update({ latest: new Set(['r0']) })
  await render()
  await click('.arrivals')
  await click('[aria-label="收藏筛选"] button:nth-child(3)')
  await click('.gallery-filter-toggle')
  await choose('按主题筛选', '1')
  await choose('排序方式', 'year-desc')
  await click('.tier-pill[data-tier="SR"]')
  await searchFor('现场版')
  expect(scope()).toBeUndefined()
  expect(host.querySelector('.gallery-empty button')?.textContent).toBe('在全部录音中搜索')
  await click('.gallery-empty button')
  expect(queryInput().value).toBe('现场版')
  expect(host.querySelector('.arrivals')?.getAttribute('aria-pressed')).toBe('false')
  expect(host.querySelector('.gallery-filter-toggle')?.getAttribute('aria-expanded')).toBe('false')
  expect(host.querySelector('.gallery-applied')?.textContent?.trim()).toBe('年份由新到旧')
  expect(host.querySelector('.catalog-item')?.ariaLabel).toContain('曲目24')
  expect(scope()).toBe('录音，已收集 1 首')
})

it('全库无结果可直接选中原词修改，清空搜索恢复焦点，隐藏的图鉴不接管快捷键', async () => {
  await render()
  await searchFor('没有这首歌')
  expect(host.querySelector('.gallery-empty button')?.textContent).toBe('修改搜索词')
  await click('.gallery-empty button')
  const input = queryInput()
  expect(input.selectionStart).toBe(0)
  expect(input.selectionEnd).toBe(input.value.length)
  await click('[aria-label="清空搜索"]')
  expect(document.activeElement).toBe(input)
  input.blur()
  const collection = host.querySelector('main')!
  collection.hidden = true
  const shortcut = new KeyboardEvent('keydown', { key: '/', cancelable: true })
  act(() => { window.dispatchEvent(shortcut) })
  expect(shortcut.defaultPrevented).toBe(false)
  expect(document.activeElement).not.toBe(input)
})

it('第 2 页按全局年份顺序保存所有已收集版本，跳过未收集，保存不请求分片且试听只补当前曲目', async () => {
  const add = vi.spyOn(storage, 'addPlaylistItems').mockResolvedValue()
  const resolve = vi.fn(async (ids: string[]) => ids.map((id) => catalog[Number(id.slice(1))]))
  update({ catalog: [], directory: { entries, initial: [], albums: [], source: 'shards', shardCount: 2, resolve } })
  await render()
  await choose('排序方式', 'year-asc')
  await choose('跳转至录音页', '2')
  expect(host.querySelectorAll('.catalog-item')).toHaveLength(6)
  expect(scope()).toBe('录音，已收集 24 首')
  resolve.mockClear()
  await click('.library-music .batch-save')
  await submit()
  expect(add).toHaveBeenCalledExactlyOnceWith(list.id, owned.map(({ recordingId }) => ({ recordingId })))
  expect(resolve).not.toHaveBeenCalled()
  await click('.library-music .batch-listen')
  expect(document.querySelector('.queue-position span')?.textContent).toBe('1 / 24')
  expect(document.querySelector('.queue-track h2')?.textContent).toBe('曲目0')
  expect(resolve).toHaveBeenCalledExactlyOnceWith(['r0'])
  await click('dialog .close')
  await choose('跳转至录音页', '1')
  expect(host.querySelector('.batch-saved')?.textContent).toContain(list.name)
  await click('[aria-label="收藏筛选"] button:nth-child(3)')
  expect(scope()).toBeUndefined()
})

it('本期上新叠加搜索时，等待检索数据后只提交命中的已收集版本', async () => {
  const add = vi.spyOn(storage, 'addPlaylistItems').mockResolvedValue()
  let finish!: (columns: [string, string, string][]) => void
  const search = () => new Promise<[string, string, string][]>((done) => { finish = done })
  const resolve = async (ids: string[]) => ids.map((id) => catalog[Number(id.slice(1))])
  update({
    catalog: [], latest: new Set(['r0', 'r2', 'r24']),
    directory: { entries, initial: [], albums: [], source: 'shards', shardCount: 2, resolve, search },
  })
  await render()
  await click('.arrivals')
  expect(scope()).toBe('录音，已收集 2 首')
  await searchFor('城市 录音室版')
  expect(host.textContent).toContain('正在读取检索数据')
  expect(scope()).toBeUndefined()
  await act(async () => finish(catalog.map(({ title, album, version }) => [title, album, version])))
  expect(scope()).toBe('录音，已收集 1 首')
  await click('.batch-save')
  await submit()
  expect(add).toHaveBeenCalledExactlyOnceWith(list.id, [{ recordingId: 'r0' }])
  await click('[aria-label="清空搜索"]')
  expect(host.querySelector('.batch-saved')).toBeNull()
})

it('取消喜欢导致筛选结果清空时，仍可试听当前队列', async () => {
  await render()
  await click('[aria-label="收藏筛选"] button:nth-child(4)')
  await click('.library-music .batch-listen')
  const player = document.querySelector('.queue-player')
  expect(player?.querySelector('h2')?.textContent).toBe('曲目24')
  await render(owned.map((row) => ({ ...row, favorite: false })))
  expect(scope()).toBeUndefined()
  expect(document.querySelector('.queue-player')).toBe(player)
  await click('dialog .close')
  expect(host.textContent).toContain('暂无喜欢的卡片')
})
