// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Albums } from './Albums'
import * as storage from './library'
import { getProgress } from './progress'
import { update, useSession } from './session'

const credit = { artist: '钢琴师', year: 2024 }
const winter = {
  ...credit, albumId: 'winter', title: '冬日', trackCount: 3, recordingIds: ['intro', 'song-studio', 'outro'],
}
const summer = {
  ...credit, albumId: 'summer', title: '夏日', trackCount: 1, recordingIds: ['song-live'],
}
const albums = [winter, summer]
const catalog: storage.Recording[] = albums.flatMap((album) =>
  album.recordingIds.map((recordingId, i): storage.Recording => ({
    ...credit, recordingId, songId: recordingId.split('-')[0], title: recordingId,
    track: i + 1, album: album.title, themes: ['mandarin'], version: album === winter ? '录音室版' : '现场版',
  })),
).reverse()
const list = { id: 'p1', name: '旅行', createdAt: 1, items: [] }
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
  update({ catalog, albums, playlists: [list] })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  update(useSession.getInitialState())
  Object.assign(dialog, original)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function render(selected = winter.albumId, ids = ['outro', 'song-live', 'intro']) {
  const rows = ids.map((recordingId, collectedAt) => ({ recordingId, collectedAt, favorite: false }))
  const owned = new Map(rows.map((item) => [item.recordingId, item]))
  const progress = getProgress(albums, owned, [])
  return act(async () => {
    update({ owned: rows })
    root.render(
      <Albums progress={progress} owned={owned} selected={selected} select={vi.fn()} explore={vi.fn()} show={vi.fn()} />,
    )
  })
}

const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!
const click = (selector: string) => act(() => button(selector).click())
const group = () => host.querySelector('.library-music')

it('未收集筛选期间补齐最后一首后自动显示全部曲目，可返回到当前专辑位置', async () => {
  await render()
  click('[aria-label="曲目筛选"] button:last-child')
  expect(host.querySelectorAll('.track-row')).toHaveLength(1)
  await render(winter.albumId, winter.recordingIds)
  expect(host.querySelector('[aria-label="曲目筛选"]')).toBeNull()
  expect(host.querySelectorAll('.track-row')).toHaveLength(3)
  expect(group()?.getAttribute('aria-label')).toBe('专辑，已收集 3 首')
  click('.album-back')
  expect(document.activeElement).toBe(host.querySelector('.album-switch [aria-pressed=true]'))
})

it('空进度筛选仍能从专辑目录选中第一张专辑', () => {
  const select = vi.fn()
  const progress = getProgress([...albums, { ...winter, albumId: 'spring', title: '春日' }], new Map(), [])
  act(() => root.render(
    <Albums progress={progress} selected="" select={select} explore={vi.fn()} show={vi.fn()} />,
  ))
  click('.album-filter-pill:last-child')
  expect(host.querySelector('.album-filter-empty')).not.toBeNull()
  click('.album-picker .ui-select-trigger')
  click('.album-menu [role=option]')
  expect(select).toHaveBeenCalledWith(winter.albumId)
  expect(host.querySelector('.album-title h2')?.textContent).toBe(winter.title)
})

it('专辑试听和批量保存只用已收集的指定录音，复用整专详情并保持专辑曲序', async () => {
  const resolve = vi.fn(async (ids: string[]) => ids.map((id) => catalog.find((r) => r.recordingId === id)!))
  const entries = catalog.map(({ songId, recordingId, artist, year, themes }) => ({
    songId, recordingId, artist, year, themes,
  }))
  update({ directory: { source: 'shards', entries, albums, initial: [], shardCount: 2, resolve } })
  const save = vi.spyOn(storage, 'addPlaylistItems').mockResolvedValue(undefined)
  await render()
  expect(group()?.getAttribute('aria-label')).toBe('专辑，已收集 2 首')
  click('.library-music .batch-listen')
  expect(document.querySelector('.queue-position span')?.textContent).toBe('1 / 2')
  expect(document.querySelector('.queue-track h2')?.textContent).toBe('intro')
  click('.queue-controls button:last-child')
  expect(document.querySelector('.queue-track h2')?.textContent).toBe('outro')
  click('dialog .close')
  click('.library-music .batch-save')
  await act(async () => button('.mix-batch .mix-destinations button').click())
  expect(save).toHaveBeenCalledExactlyOnceWith(list.id, [{ recordingId: 'intro' }, { recordingId: 'outro' }])
  expect(resolve).toHaveBeenCalledExactlyOnceWith(winter.recordingIds)
})

it('未收集筛选和零收藏隐藏整批操作，切换专辑后按新专辑匹配', async () => {
  await render(winter.albumId, ['song-live'])
  expect(group()).toBeNull()
  expect(host.querySelector('.album-preview-link')).not.toBeNull()
  await render()
  click('[aria-label="曲目筛选"] button:last-child')
  expect(group()).toBeNull()
  expect(host.querySelector('.track-row .track-name')?.textContent).toBe('song-studio')
  click('[aria-label="曲目筛选"] button:first-child')
  expect(group()).not.toBeNull()
  await render(summer.albumId)
  expect(group()?.getAttribute('aria-label')).toBe('专辑，已收集 1 首')
  click('.library-music .batch-listen')
  expect(document.querySelector('.queue-track h2')?.textContent).toBe('song-live')
})
