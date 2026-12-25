// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import catalog from '../public/catalog.json'
import * as storage from './library'
import * as audio from './melody'
import { QueuePlayer } from './QueuePlayer'
import { OpenPlaylistContext } from './PlaylistLink'
import { update, useSession } from './session'
import { libraryTracks } from './tracks'

const owned = [{ recordingId: 'jay-sunny-day-live-2004', collectedAt: 1, favorite: false }]
const melody = { id: 1, seed: 0, collectedAt: 2, favorite: false, rarity: 'N' as const }
const tracks = libraryTracks(storage.parseCatalog(catalog), owned, [melody]).tracks
const list = { id: 'road', name: '在路上', createdAt: 1, items: [] }
const host = document.createElement('div')
const dialog = HTMLDialogElement.prototype
const original = { showModal: dialog.showModal, close: dialog.close }
const play = vi.fn<typeof audio.playMelody>()
const stop = vi.fn()
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  dialog.showModal = function () { this.open = true }
  dialog.close = function () { this.open = false }
  play.mockReset().mockReturnValue(stop.mockReset())
  vi.spyOn(audio, 'playMelody').mockImplementation(play)
  update({ owned, melodies: [melody], playlists: [list] })
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  update(useSession.getInitialState())
  Object.assign(dialog, original)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const open = (start = 0) => act(() => root.render(<QueuePlayer tracks={tracks} start={start} close={vi.fn()} />))
const favorite = () => host.querySelector<HTMLButtonElement>('.queue-favorite')!
const save = () => host.querySelector<HTMLButtonElement>('.add-song')!

it.each(['单曲', '完整队列'])('%s保存后保持试听和清单，主动查看才关闭播放器并打开对应歌单', async (kind) => {
  const visit = vi.fn()
  const close = vi.fn()
  vi.spyOn(storage, 'addPlaylistItems').mockResolvedValue()
  update({ playlists: [list, { ...list, id: 'second' }] })
  act(() => root.render(
    <OpenPlaylistContext.Provider value={visit}>
      <QueuePlayer tracks={tracks} start={0} close={close} />
    </OpenPlaylistContext.Provider>,
  ))
  if (kind === '完整队列') {
    act(() => host.querySelector<HTMLButtonElement>('.queue-list-toggle')!.click())
    act(() => host.querySelector<HTMLButtonElement>('.queue-save')!.click())
  } else act(() => save().click())
  await act(async () => document.querySelectorAll<HTMLButtonElement>('.mix-destinations button')[1].click())
  expect(close).not.toHaveBeenCalled()
  expect(visit).not.toHaveBeenCalled()
  expect(stop).not.toHaveBeenCalled()
  expect(host.querySelector('.queue-saved')?.textContent).toContain('在路上')
  if (kind === '完整队列') {
    expect(host.querySelector('.queue-drawer')).not.toBeNull()
    act(() => host.querySelector<HTMLButtonElement>('.queue-list-toggle')!.click())
  }
  const direct = host.querySelector<HTMLButtonElement>('.queue-saved button')!
  act(() => update({ busy: true }))
  expect(direct.disabled).toBe(true)
  act(() => update({ busy: false }))
  act(() => direct.click())
  expect(close).toHaveBeenCalledOnce()
  expect(visit).toHaveBeenCalledExactlyOnceWith('second')
})

it('按种子定位重编号后的旋律，保存中防连点，跟随实时喜欢状态且不重启播放', async () => {
  const toggle = vi.spyOn(storage, 'toggleMelody').mockResolvedValue()
  open()
  act(() => update({ melodies: [{ ...melody, id: 72, favorite: true }] }))
  expect(favorite().getAttribute('aria-pressed')).toBe('true')
  await act(async () => {
    favorite().click()
    favorite().click()
  })
  expect(toggle).toHaveBeenCalledExactlyOnceWith(72, 0)
  act(() => update({ melodies: [{ ...melody, id: 72 }] }))
  expect(favorite().getAttribute('aria-pressed')).toBe('false')
  expect(play).toHaveBeenCalledOnce()
  expect(stop).not.toHaveBeenCalled()
})

it('嵌套歌单弹窗隔离切歌快捷键，连播结束后仍保存弹窗打开时的曲目', async () => {
  const add = vi.spyOn(storage, 'addPlaylistItems').mockResolvedValue()
  open()
  act(() => save().click())
  expect(document.querySelectorAll('dialog[open]')).toHaveLength(2)
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })) })
  expect(stop).not.toHaveBeenCalled()
  act(() => play.mock.calls[0][1](false, true))
  expect(host.querySelector('h2')?.textContent).toBe(tracks[1].title)
  expect(document.querySelector('.mix-dialog p')?.textContent).toBe(tracks[0].title)
  await act(async () => document.querySelector<HTMLButtonElement>('.mix-destinations button')!.click())
  expect(add).toHaveBeenCalledExactlyOnceWith(list.id, [{ seed: 0 }])
  expect(document.querySelectorAll('dialog[open]')).toHaveLength(1)
  expect(host.querySelector('iframe')).toBeNull()
})

it('真实录音按版本写入，失败可重试，歌单和喜欢更新均保留原播放器', async () => {
  const toggle = vi.spyOn(storage, 'toggleFavorite').mockRejectedValueOnce(new Error('quota')).mockResolvedValue()
  open(1)
  const player = host.querySelector('iframe')
  expect(player).not.toBeNull()
  await act(async () => favorite().click())
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('请重试')
  await act(async () => favorite().click())
  expect(toggle).toHaveBeenLastCalledWith(owned[0].recordingId)
  expect(host.querySelector('[role="alert"]')).toBeNull()
  act(() => update({ owned: [{ ...owned[0], favorite: true }], playlists: [{ ...list, items: [tracks[1].item] }] }))
  expect(save().getAttribute('aria-pressed')).toBe('true')
  expect(favorite().getAttribute('aria-pressed')).toBe('true')
  expect(host.querySelector('iframe')).toBe(player)
  act(() => update({ owned: [] }))
  expect(host.querySelector('.queue-collection')?.hasAttribute('hidden')).toBe(true)
})
