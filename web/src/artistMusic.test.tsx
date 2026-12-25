// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Artists } from './Artists'
import { OpenPlaylistContext } from './LibraryMusic'
import * as storage from './library'
import { update, useSession } from './session'

const entries: storage.RecordingIndex[] = Array.from({ length: 34 }, (_, i) => ({
  recordingId: 'r' + i, songId: 's' + (i === 32 ? 1 : i),
  artist: i === 0 ? '林间与海' : i === 33 ? '清泉' : '林间',
  themes: ['asia'], year: 2020,
}))
const catalog: storage.Recording[] = entries.map((entry, i) => ({
  ...entry, title: i === 32 ? '曲目1' : '曲目' + i, album: '月光',
  version: i === 32 ? '现场版' : '录音室版', track: i + 1,
}))
const owned = [32, 0, 1].map((i) => ({ recordingId: 'r' + i, collectedAt: i, favorite: i === 1 }))
const list = { id: 'p1', name: '冬夜', createdAt: 1, items: [] }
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
  update({ catalog, owned, playlists: [list] })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  Object.assign(dialog, original)
  update(useSession.getInitialState())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const render = (open = vi.fn()) => act(async () => {
  root.render(
    <OpenPlaylistContext.Provider value={open}>
      <Artists mode="artists" initialArtist="林间" show={vi.fn()} target={vi.fn()} />
    </OpenPlaylistContext.Provider>,
  )
})
const click = (selector: string) => act(async () => document.querySelector<HTMLButtonElement>(selector)!.click())
const selectArtist = (name: string) => act(async () => {
  const buttons = Array.from(host.querySelectorAll<HTMLButtonElement>('.artist-roster button'))
  buttons.find((button) => button.querySelector('span:nth-child(2)')?.textContent === name)!.click()
})
const scope = () => host.querySelector('.library-music')?.getAttribute('aria-label')
const version = () => document.querySelector('.queue-track p')?.textContent

it('从第 2 页按清单顺序保存全组已收集版本，排除合作署名，试听只补当前曲目', async () => {
  const resolve = vi.fn(async (ids: string[]) => ids.map((id) => catalog[Number(id.slice(1))]))
  update({ catalog: [], directory: { entries, initial: [], albums: [], source: 'shards', shardCount: 2, resolve } })
  const save = vi.spyOn(storage, 'addPlaylistItems').mockResolvedValue()
  const open = vi.fn()
  await render(open)
  await click('.artist-pages button:last-child')
  expect(host.querySelectorAll('.artist-track')).toHaveLength(2)
  expect(scope()).toBe('歌手，已收集 2 首')
  resolve.mockClear()

  await click('.batch-save')
  await click('.mix-batch .mix-destinations button')
  expect(save).toHaveBeenCalledExactlyOnceWith(list.id, [{ recordingId: 'r1' }, { recordingId: 'r32' }])
  expect(resolve).not.toHaveBeenCalled()
  await click('.batch-listen')
  expect(document.querySelector('.queue-position span')?.textContent).toBe('1 / 2')
  expect(version()).toContain('录音室版')
  expect(resolve).toHaveBeenCalledExactlyOnceWith(['r1'])
  await click('.queue-controls button:last-child')
  expect(resolve).toHaveBeenLastCalledWith(['r32'])
  expect(version()).toContain('现场版')
  await click('dialog .close')
  await click('.artist-pages button:first-child')
  await click('.batch-saved button')
  expect(open).toHaveBeenCalledExactlyOnceWith(list.id)
  await click('.artist-switch button:last-child')
  expect(scope()).toBeUndefined()
  await click('.artist-switch button:first-child')
  expect(host.querySelector('.batch-saved')).toBeNull()
})

it('单曲歌手不显示随机，未收集歌手和心愿单都不显示音乐操作', async () => {
  await render()
  await selectArtist('林间与海')
  expect(host.querySelector('h2')?.textContent).toBe('林间与海')
  expect(scope()).toBe('歌手，已收集 1 首')
  expect(host.querySelector('.library-shuffle')).toBeNull()
  await click('.batch-listen')
  expect(document.querySelector('.queue-track h2')?.textContent).toBe('曲目0')
  await click('dialog .close')
  await selectArtist('清泉')
  expect(host.querySelector('h2')?.textContent).toBe('清泉')
  expect(scope()).toBeUndefined()
  await act(async () => {
    update({ wishes: [{ recordingId: 'r33', addedAt: 1 }] })
    root.render(<Artists mode="wishes" show={vi.fn()} target={vi.fn()} />)
  })
  expect(host.querySelector('.artist-track')).not.toBeNull()
  expect(scope()).toBeUndefined()
})

it('随机队列在喜欢状态变化后保留，随后顺序试听仍从清单中第一首已收集录音开始', async () => {
  await render()
  vi.spyOn(Math, 'random').mockReturnValue(0)
  await click('.library-shuffle')
  expect(version()).toContain('现场版')
  const player = document.querySelector('.queue-player')
  await act(async () => update({ owned: owned.map((item) => ({ ...item, favorite: true })) }))
  expect(document.querySelector('.queue-player')).toBe(player)
  expect(version()).toContain('现场版')
  await click('dialog .close')
  await click('.batch-listen')
  expect(version()).toContain('录音室版')
})
