// @vitest-environment jsdom
import { act, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import catalog from '../public/catalog.json'
import { parseCatalog } from './library'
import { stopMelody } from './melody'
import { QueuePlayer } from './QueuePlayer'
import { update, useSession } from './session'
import { libraryTracks } from './tracks'

const [first, second, studio, live] = libraryTracks(
  parseCatalog(catalog),
  [
    { recordingId: 'jay-sunny-day-studio', collectedAt: 2, favorite: false },
    { recordingId: 'jay-sunny-day-live-2004', collectedAt: 1, favorite: false },
  ],
  [
    { id: 1, seed: 7, collectedAt: 4, favorite: false, rarity: 'R' },
    { id: 2, seed: 12, collectedAt: 3, favorite: false, rarity: 'N' },
  ],
).tracks

// Simulate the audio device but keep the real playMelody callbacks and cleanup.
class Source {
  onended: (() => void) | null = null
  connect = vi.fn()
  disconnect = vi.fn()
  stop = vi.fn(() => this.onended?.())
  start() {
    if (fail) throw new Error('Audio unavailable')
  }
}

const sources: Source[] = []
let fail = false
class Device {
  state = 'running'
  createBuffer() {
    return { copyToChannel: vi.fn() }
  }
  createBufferSource() {
    const source = new Source()
    sources.push(source)
    return source
  }
}

const host = document.createElement('div')
const dialog = HTMLDialogElement.prototype
const original = { showModal: dialog.showModal, close: dialog.close }
let root: Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('AudioContext', Device)
  dialog.showModal = vi.fn()
  dialog.close = vi.fn()
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  update(useSession.getInitialState())
  host.remove()
  Object.assign(dialog, original)
  vi.unstubAllGlobals()
  sources.length = 0
  fail = false
})

function render(start = 0, tracks = [first, second, studio, live]) {
  act(() =>
    root.render(
      <StrictMode>
        <QueuePlayer tracks={tracks} start={start} close={() => root.render(null)} />
      </StrictMode>,
    ),
  )
}
const frame = () => host.querySelector('iframe')
const position = () => host.querySelector('.queue-position span')?.textContent
const button = (name: string) =>
  Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.trim() === name)!
const click = (name: string) => act(() => button(name).click())
const finish = () => act(() => sources.at(-1)!.onended!())

it('连续播放旋律，自动切到真实录音须手动加载，换版本后旧播放器被卸载', () => {
  render()
  expect(button('上一首').disabled).toBe(true)
  expect(host.querySelector('.mel-art')).not.toBeNull()
  finish()
  expect(position()).toBe('2 / 4')
  expect(host.querySelector('h2')?.textContent).toBe(second.title)
  finish()
  expect(position()).toBe('3 / 4')
  expect(frame()).toBeNull()
  expect(host.querySelector('.release-art')).not.toBeNull()
  click('站内试听')
  const previous = frame()!
  expect(previous.src).toContain('/song/' + studio.record!.appleMusic!.slice(3))
  click('下一首')
  expect(previous.isConnected).toBe(false)
  expect(frame()?.src).toContain('/song/' + live.record!.appleMusic!.slice(3))
  expect(button('下一首').disabled).toBe(true)
})

it('从指定录音开始，手动换曲、停止、外部停止与关闭都不会误触发连播', () => {
  render(2)
  expect(frame()).not.toBeNull()
  click('上一首')
  expect(frame()).toBeNull()
  const prior = sources.at(-1)!
  const staleEnd = prior.onended!
  click('上一首')
  expect(prior.stop).toHaveBeenCalledOnce()
  act(() => staleEnd())
  expect(position()).toBe('1 / 4')
  click('停止')
  expect(position()).toBe('1 / 4')
  expect(host.textContent).toContain('已停止播放')
  click('重播')
  act(() => stopMelody())
  expect(position()).toBe('1 / 4')
  expect(host.textContent).toContain('已停止播放')
  click('重播')
  const playing = sources.at(-1)!
  act(() => host.querySelector<HTMLButtonElement>('.close')!.click())
  expect(playing.stop).toHaveBeenCalledOnce()
  expect(playing.disconnect).toHaveBeenCalledOnce()
  expect(host.querySelector('dialog')).toBeNull()
})

it('本地音频出错时保留当前位置可重试，末曲自然播完不循环', () => {
  fail = true
  render(0, [first, second])
  expect(host.textContent).toContain('播放失败')
  expect(position()).toBe('1 / 2')
  fail = false
  click('重试')
  finish()
  expect(position()).toBe('2 / 2')
  finish()
  expect(host.textContent).toContain('播放完毕')
  expect(position()).toBe('2 / 2')
  expect(button('重播')).toBeDefined()
})

it('自动连播进入未加载的录音时才取该条详情，并等待用户主动加载官方播放器', async () => {
  const record = studio.record!
  const { recordingId, songId, artist, year, themes } = record
  const entry = { recordingId, songId, artist, year, themes }
  const resolve = vi.fn(async () => [record])
  update({
    directory: { entries: [entry], initial: [], source: 'shards', shardCount: 1, albums: [], resolve },
  })
  const pending = libraryTracks([entry], [{ recordingId, favorite: false, collectedAt: 0 }], []).tracks[0]
  render(0, [first, pending])
  expect(resolve).not.toHaveBeenCalled()
  expect(host.textContent).toContain('下一首录音需点击试听')
  await act(async () => sources.at(-1)!.onended!())
  expect(position()).toBe('2 / 2')
  expect(resolve).toHaveBeenCalledExactlyOnceWith([recordingId])
  expect(host.querySelector('.queue-track h2')?.textContent).toBe(record.title)
  expect(frame()).toBeNull()
  click('站内试听')
  expect(frame()?.src).toContain('/song/' + record.appleMusic!.slice(3))
})
