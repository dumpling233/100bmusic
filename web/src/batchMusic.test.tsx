// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { OpenPlaylistContext } from './LibraryMusic'
import { History } from './History'
import { Reveal } from './Reveal'
import type { Melody } from './game'
import * as storage from './library'
import type { BatchCard, Recording, RecordingIndex } from './library'
import { update, useSession } from './session'

const host = document.createElement('div')
const dialog = HTMLDialogElement.prototype
const original = { showModal: dialog.showModal, close: dialog.close }
const home = vi.fn()
const openPlaylist = vi.fn()
let root: Root
const entries: RecordingIndex[] = Array.from({ length: 62 }, (_, i) => ({
  recordingId: 'r' + i, songId: 'song', artist: '艺人', themes: ['mandarin'], year: 2025,
}))
const catalog: Recording[] = entries.map((entry, i) => ({
  ...entry, title: '曲目' + i, version: '版本' + i, album: '灯火', track: i + 1,
}))
const melody: Melody = { id: 42, seed: 0, collectedAt: 123, favorite: false, rarity: 'N' }
const list = { id: 'p1', name: '旅行', createdAt: 123, items: [] }

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('scrollTo', vi.fn())
  dialog.showModal = function () { this.open = true }
  dialog.close = function () { this.open = false }
  document.body.append(host)
  root = createRoot(host)
  update({
    catalog,
    owned: entries.map(({ recordingId }, i) => ({ recordingId, favorite: false, collectedAt: i })),
    sound: false,
    playlists: [list],
    melodies: [melody],
  })
})

afterEach(() => {
  act(() => root.unmount())
  update(useSession.getInitialState())
  host.remove()
  Object.assign(dialog, original)
  home.mockClear()
  openPlaylist.mockClear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function reveal(batch: BatchCard[]) {
  update({ batch, openedAll: batch.length > 10 })
  act(() => root.render(
    <OpenPlaylistContext.Provider value={openPlaylist}>
      <Reveal overlayOpen={false} inRoom={false} home={home} listen={vi.fn()} library={vi.fn()} />
    </OpenPlaylistContext.Provider>,
  ))
}

const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!
const click = (selector: string) => act(() => button(selector).click())
const submit = () => act(async () => button('.mix-batch .mix-destinations button').click())

function choose(value: string) {
  const select = host.querySelector<HTMLSelectElement>('.batch-music select')!
  act(() => {
    select.value = value
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

it('翻完本页才可操作，按稀有度跨页选中已结算的录音，保留同曲不同版本及原始顺序', async () => {
  const save = vi.spyOn(storage, 'addPlaylistItems').mockResolvedValue(undefined)
  const batch: BatchCard[] = catalog.map((record, i) => ({
    record, rarity: i === 0 || i === 61 ? 'SR' : 'R',
  }))
  reveal(batch)
  expect(host.querySelector('.batch-music')).toBeNull()
  click('.flip-all')
  expect(host.querySelector('.batch-music-count')?.textContent).toContain('62 首')
  click('.reveal-tier-pill:nth-child(2)')
  click('.batch-save')
  expect(document.querySelector('.mix-batch p')?.textContent).toBe('SR · 2 首')
  await submit()
  expect(save).toHaveBeenCalledExactlyOnceWith(list.id, [{ recordingId: 'r0' }, { recordingId: 'r61' }])
  expect(host.querySelector('.batch-saved')?.textContent).toContain('旅行')
  expect(openPlaylist).not.toHaveBeenCalled()
  expect(useSession.getState().batch).toBe(batch)
  expect(host.querySelectorAll('.turn[data-front="true"]')).toHaveLength(2)
  click('.batch-saved button')
  expect(openPlaylist).toHaveBeenCalledExactlyOnceWith(list.id)
})

it('新建后等目标 ID 同步再显示查看入口，重名或删除都不会错开其他歌单', async () => {
  vi.spyOn(storage, 'createPlaylist').mockResolvedValue('new-id')
  reveal([{ melody, rarity: 'N' }, { record: catalog[0], rarity: 'R' }])
  click('.flip-all')
  click('.batch-save')
  const input = document.querySelector<HTMLInputElement>('.mix-batch input')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, list.name)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => button('.mix-batch form button').click())
  expect(host.querySelector('.batch-saved')).toBeNull()
  const created = { ...list, id: 'new-id' }
  act(() => update({ playlists: [list, created] }))
  expect(button('.batch-saved button').textContent).toContain('查看歌单')
  click('.batch-saved button')
  expect(openPlaylist).toHaveBeenCalledExactlyOnceWith(created.id)
  act(() => update({ playlists: [list, { ...created, name: '更名' }] }))
  expect(host.querySelector('.batch-saved')?.textContent).toContain('更名')
  act(() => update({ playlists: [list] }))
  expect(host.querySelector('.batch-saved')).toBeNull()
})

it('混合批次按类型试听与保存，打开队列后 Esc 不会离开翻卡页', async () => {
  const save = vi.spyOn(storage, 'addPlaylistItems').mockResolvedValue(undefined)
  reveal([
    { melody, rarity: 'N' },
    { record: catalog[2], rarity: 'R' },
    { record: catalog[0], rarity: 'R' },
  ])
  click('.flip-all')
  choose('录音')
  click('.batch-listen')
  expect(document.querySelector('.queue-position span')?.textContent).toBe('1 / 2')
  expect(document.querySelector('.queue-track h2')?.textContent).toBe('曲目2')
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
  expect(home).not.toHaveBeenCalled()
  click('dialog .close')
  choose('旋律')
  click('.batch-save')
  await submit()
  expect(save).toHaveBeenCalledExactlyOnceWith(list.id, [{ seed: 0 }])
  choose('录音')
  expect(host.querySelector('.batch-saved')).toBeNull()
})

it('第二页未载入的分片仍可存入歌单，试听复用已载入的卡片，热缓存直接显示曲名', async () => {
  const save = vi.spyOn(storage, 'addPlaylistItems').mockResolvedValue(undefined)
  const resolve = vi.fn(async () => [catalog[61]])
  update({ catalog: [], directory: {
    entries, source: 'shards', albums: [], initial: [], shardCount: 3, resolve,
    peek: (id) => id === 'r60' ? catalog[60] : undefined,
  } })
  reveal(entries.map((entry, i) => i < 60 ? { record: catalog[i], rarity: 'R' } : { entry, rarity: 'SR' }))
  click('.flip-all')
  click('.batch-save')
  await submit()
  expect(save.mock.calls[0][1]).toEqual(entries.map(({ recordingId }) => ({ recordingId })))
  click('.batch-listen')
  expect(document.querySelector('.queue-track h2')?.textContent).toBe('曲目0')
  click('.queue-list-toggle')
  click('.queue-pages [aria-label="下一页"]')
  click('.queue-pages [aria-label="下一页"]')
  expect(document.querySelector('.queue-drawer strong')?.textContent).toBe('曲目60')
  expect(resolve).not.toHaveBeenCalled()
  await act(async () => button('.queue-drawer li:last-child button').click())
  expect(resolve).toHaveBeenCalledExactlyOnceWith(['r61'])
  expect(document.querySelector('.queue-drawer .is-active strong')?.textContent).toBe('曲目61')
})

it('历史批次复用稳定种子，跳过缺失项和失效录音，不让重复引用覆盖歌单顺序', async () => {
  const save = vi.spyOn(storage, 'addPlaylistItems').mockResolvedValue(undefined)
  update({ history: [{
    id: 'log', openedAt: 123, label: '合辑包', quantity: 1, xp: 10,
    cards: [
      { recordingId: 'gone', rarity: 'R' },
      { seed: 0, rarity: 'N' },
      { recordingId: 'r1', rarity: 'R' },
      { seed: 9999, rarity: 'N' },
      { seed: 0, rarity: 'N' },
    ],
  }] })
  act(() => root.render(
    <OpenPlaylistContext.Provider value={openPlaylist}>
      <History show={vi.fn()} />
    </OpenPlaylistContext.Provider>,
  ))
  expect(host.querySelector('.batch-music')?.textContent).toContain('本批 2 首')
  click('.batch-save')
  await submit()
  expect(save).toHaveBeenCalledExactlyOnceWith(list.id, [{ seed: 0 }, { recordingId: 'r1' }])
  click('.batch-saved button')
  expect(openPlaylist).toHaveBeenCalledExactlyOnceWith(list.id)
})
