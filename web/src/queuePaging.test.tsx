// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { RecordingIndex } from './library'
import * as audio from './melody'
import { QueuePlayer } from './QueuePlayer'
import { update, useSession } from './session'
import { libraryTracks, type Track } from './tracks'

const host = document.createElement('div')
const dialog = HTMLDialogElement.prototype
const original = { showModal: dialog.showModal, close: dialog.close }
let root: Root
const play = vi.fn<typeof audio.playMelody>()
const stop = vi.fn()

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  dialog.showModal = vi.fn()
  dialog.close = vi.fn()
  play.mockReset().mockReturnValue(stop.mockReset())
  vi.spyOn(audio, 'playMelody').mockImplementation(play)
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  update(useSession.getInitialState())
  host.remove()
  Object.assign(dialog, original)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function melodies(count: number) {
  return libraryTracks([], [], Array.from({ length: count }, (_, i) => ({
    id: i + 1, seed: i + 1, rarity: 'N' as const, favorite: false, collectedAt: count - i,
  }))).tracks
}

const button = (selector: string) => host.querySelector<HTMLButtonElement>(selector)!
const click = (selector: string) => act(() => button(selector).click())
const items = () => host.querySelectorAll('.queue-drawer-item')
const active = () => host.querySelector('.queue-drawer-item[aria-current="true"] .queue-drawer-idx')?.textContent
const nextPage = '[aria-label="下一页"]'
const prevPage = '[aria-label="上一页"]'

function open(tracks: Track[], start: number) {
  act(() => root.render(<QueuePlayer tracks={tracks} start={start} close={vi.fn()} />))
  click('.queue-list-toggle')
}

it('浏览、定位和收起长队列不打断播放，直跳末页只读取点击的录音', async () => {
  const entries: RecordingIndex[] = Array.from({ length: 60 }, (_, i) => ({
    recordingId: 'rec-' + i, songId: 'song-' + i, artist: '歌手' + i, themes: ['asia'], year: 2024,
  }))
  const resolve = vi.fn(async () => [
    { ...entries[59], title: '末页曲目', album: '专辑', version: '原版', track: 1 },
  ])
  update({ directory: { entries, initial: [], source: 'shards', shardCount: 2, albums: [], resolve } })
  const owned = entries.map(({ recordingId }, i) => ({ recordingId, favorite: false, collectedAt: 100 - i }))
  open([...melodies(1), ...libraryTracks(entries, owned, []).tracks], 0)
  expect(items()).toHaveLength(30)
  expect(button(prevPage).disabled).toBe(true)
  click(nextPage)
  expect(active()).toBeUndefined()
  expect(host.querySelector('.queue-drawer-idx')?.textContent).toBe('31')
  click('.queue-pages button:last-child')
  expect(active()).toBe('01')
  click(nextPage)
  click('.queue-list-toggle')
  click('.queue-list-toggle')
  expect(active()).toBe('01')
  click(nextPage)
  click(nextPage)
  expect(items()).toHaveLength(1)
  expect(button(nextPage).disabled).toBe(true)
  expect(host.querySelector('.queue-drawer-idx')?.textContent).toBe('61')
  expect(resolve).not.toHaveBeenCalled()
  expect(play).toHaveBeenCalledOnce()
  expect(stop).not.toHaveBeenCalled()
  await act(async () => button('.queue-drawer-item').click())
  expect(active()).toBe('61')
  expect(stop).toHaveBeenCalledOnce()
  expect(resolve).toHaveBeenCalledExactlyOnceWith(['rec-59'])
  expect(host.querySelector('h2')?.textContent).toBe('末页曲目')
  expect(host.querySelector('.queue-drawer-item.is-active strong')?.textContent).toBe('末页曲目')
  click(prevPage)
  expect(items()).toHaveLength(30)
  expect(resolve).toHaveBeenCalledOnce()
})

it('从指定页开始，连播和键盘切歌跨页后清单自动跟随当前曲目', () => {
  open(melodies(61), 59)
  expect(active()).toBe('60')
  expect(host.querySelector('.queue-pages span')?.textContent).toBe('2 / 3 页')
  act(() => play.mock.calls[0][1](false, true))
  expect(active()).toBe('61')
  expect(items()).toHaveLength(1)
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' })) })
  expect(active()).toBe('60')
  expect(items()).toHaveLength(30)
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })) })
  expect(active()).toBe('61')
})

it('30 首以内保留原清单，进度条帧更新不重新读取列表条目', () => {
  const frame = vi.fn<(callback: FrameRequestCallback) => number>().mockReturnValue(1)
  vi.stubGlobal('requestAnimationFrame', frame)
  const tracks = melodies(30)
  const readTitle = vi.fn(() => '队尾曲目')
  Object.defineProperty(tracks[29], 'title', { get: readTitle })
  open(tracks, 0)
  expect(host.querySelector('.queue-pages')).toBeNull()
  expect(items()).toHaveLength(30)
  expect(readTitle).toHaveBeenCalled()
  readTitle.mockClear()
  act(() => frame.mock.calls[0][0](performance.now() + 1300))
  expect(host.querySelector('.queue-progress-times span')?.textContent).toBe('0:01')
  expect(readTitle).not.toHaveBeenCalled()
})
