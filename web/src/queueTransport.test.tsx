// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { QueuePlayer } from './QueuePlayer'
import { melodyTrack } from './tracks'

const tracks = [7, 12].map((seed, i) =>
  melodyTrack({ seed, id: i + 1, collectedAt: 2 - i, rarity: 'N', favorite: false }),
)
const host = document.createElement('div')
const proto = HTMLDialogElement.prototype
const original = { showModal: proto.showModal, close: proto.close }
let root: Root
let now: number
let frame: FrameRequestCallback

class Source {
  onended: (() => void) | null = null
  start = vi.fn()
  stop = vi.fn(() => this.onended?.())
  connect = vi.fn()
  disconnect = vi.fn()
}
const sources: Source[] = []
class AudioDevice {
  state = 'running'
  get currentTime() {
    return now
  }
  createBuffer() {
    return { copyToChannel: vi.fn() }
  }
  createBufferSource() {
    const source = new Source()
    sources.push(source)
    return source
  }
}

beforeEach(() => {
  now = 50
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('AudioContext', AudioDevice)
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frame = callback
    return 1
  })
  proto.showModal = function () { this.open = true }
  proto.close = function () { this.open = false }
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<QueuePlayer tracks={tracks} start={0} close={vi.fn()} />))
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  Object.assign(proto, original)
  vi.unstubAllGlobals()
  sources.length = 0
})

const slider = () => host.querySelector<HTMLInputElement>('input[type="range"]')!
const index = () => host.querySelector('.queue-position span')?.textContent
const click = (label: string) => act(() => {
  Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.trim() === label)!.click()
})
const arrow = (target: EventTarget) => act(() => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
})
const pointer = (type: string) => act(() => {
  slider().dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0 }))
})
function change(seconds: number) {
  act(() => {
    const input = slider()
    input.valueAsNumber = seconds
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

it('按音频时钟读进度，暂停保留帧间的精确位置，继续可多次累积，停止归零', () => {
  act(() => frame(performance.now() + 3000))
  expect(slider().valueAsNumber).toBe(0)
  now += 1.25
  act(() => frame(performance.now() + 4000))
  expect(slider().valueAsNumber).toBe(1.25)
  now += 0.125
  click('暂停')
  expect(slider().valueAsNumber).toBe(1.375)
  expect(sources[0].stop).toHaveBeenCalledOnce()
  now += 10
  click('继续')
  expect(sources[1].start).toHaveBeenCalledExactlyOnceWith(0, 1.375)
  now += 0.5
  click('暂停')
  expect(slider().valueAsNumber).toBe(1.875)
  click('停止')
  expect(slider().valueAsNumber).toBe(0)
  click('重播')
  expect(sources[2].start).toHaveBeenCalledExactlyOnceWith(0, 0)
})

it('拖动只更新预览，松手从选定位置续播，旧音源结束不会抢先切歌', () => {
  const oldEnd = sources[0].onended!
  pointer('pointerdown')
  change(2)
  change(3.5)
  expect(slider().valueAsNumber).toBe(3.5)
  expect(sources).toHaveLength(1)
  pointer('pointerup')
  expect(sources[1].start).toHaveBeenCalledExactlyOnceWith(0, 3.5)
  act(() => oldEnd())
  expect(index()).toBe('1 / 2')
  act(() => sources[1].onended!())
  expect(index()).toBe('2 / 2')
  expect(sources[2].start).toHaveBeenCalledExactlyOnceWith(0, 0)
})

it('取消拖动恢复原位置，暂停时拖动或按方向键不出声，手动到末尾不连播', () => {
  now += 1.5
  pointer('pointerdown')
  change(4)
  pointer('pointercancel')
  expect(sources[1].start).toHaveBeenCalledExactlyOnceWith(0, 1.5)
  click('暂停')
  pointer('pointerdown')
  change(1)
  pointer('pointerup')
  arrow(slider())
  expect(slider().valueAsNumber).toBe(1.5)
  expect(sources).toHaveLength(2)
  click('继续')
  change(Number(slider().max))
  expect(index()).toBe('1 / 2')
  expect(sources).toHaveLength(3)
  expect(host.textContent).toContain('播放完毕')
})

it('歌单弹窗打开时忽略切歌快捷键，关闭后仍然可以切歌', () => {
  const nested = document.createElement('dialog')
  nested.open = true
  host.append(nested)
  arrow(window)
  expect(index()).toBe('1 / 2')
  nested.remove()
  arrow(window)
  expect(index()).toBe('2 / 2')
})
