// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Sky } from './Sky'
import { drawDust } from './skyField'

const context = { setTransform: vi.fn(), fillRect: vi.fn() }
const host = document.createElement('div')
let root: Root
let width: number
let resize: () => void
let intersect: (entries: { isIntersecting: boolean }[]) => void
let frame: FrameRequestCallback | undefined
const motion = Object.assign(new EventTarget(), { matches: false })
const mouse = () => window.dispatchEvent(Object.assign(
  new MouseEvent('pointermove', { clientX: window.innerWidth, clientY: 0 }),
  { pointerType: 'mouse' },
))
function flushFrame() {
  const next = frame!
  frame = undefined
  next(0)
}

beforeEach(() => {
  width = 390
  motion.matches = false
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('devicePixelRatio', 3)
  vi.stubGlobal('matchMedia', () => motion)
  vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockImplementation(() => width)
  vi.spyOn(HTMLCanvasElement.prototype, 'clientHeight', 'get').mockReturnValue(420)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
  vi.stubGlobal('ResizeObserver', class {
    constructor(fn: typeof resize) { resize = fn }
    observe() { resize() }
    disconnect() {}
  })
  vi.stubGlobal('IntersectionObserver', class {
    constructor(fn: typeof intersect) { intersect = fn }
    observe() {}
    disconnect() {}
  })
  vi.stubGlobal('requestAnimationFrame', vi.fn((fn: FrameRequestCallback) => {
    frame = fn
    return 0
  }))
  vi.stubGlobal('cancelAnimationFrame', () => { frame = undefined })
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
  frame = undefined
})

it('远近星尘的分布不同，同尺寸重建时位置可复现', () => {
  const canvas = document.createElement('canvas')
  drawDust(canvas, false)
  const far = context.fillRect.mock.calls.slice()
  expect(far.length).toBeGreaterThan(0)
  context.fillRect.mockClear()
  drawDust(canvas, true)
  expect(context.fillRect.mock.calls.length).toBeLessThan(far.length)
  expect(context.fillRect.mock.calls[0]).not.toEqual(far[0])
  context.fillRect.mockClear()
  drawDust(canvas, false)
  expect(context.fillRect.mock.calls).toEqual(far)
})

it('限制高分屏的两层位图总像素，零尺寸时跳过绘制', () => {
  const canvas = document.createElement('canvas')
  drawDust(canvas, false)
  expect(canvas.width).toBe(488)
  width = 3840
  drawDust(canvas, true)
  expect(canvas.width * canvas.height).toBeLessThan(602_000)
  width = 0
  drawDust(canvas, true)
  expect(context.setTransform).toHaveBeenCalledTimes(2)
})

it('保留音符、星光与流星，静置时不调度帧，尺寸不变不重画', () => {
  act(() => root.render(<Sky />))
  expect(host.querySelectorAll('.note')).toHaveLength(4)
  expect(host.querySelectorAll('.sky-star').length).toBeGreaterThan(0)
  expect(host.querySelector('.sky-meteor')).toBeTruthy()
  expect(host.querySelectorAll('canvas')).toHaveLength(2)
  const count = context.fillRect.mock.calls.length
  expect(count).toBeGreaterThan(0)
  resize()
  act(() => root.render(<Sky />))
  expect(context.fillRect).toHaveBeenCalledTimes(count)
  expect(context.setTransform).toHaveBeenCalledTimes(2)
  width = 1410
  resize()
  expect(context.setTransform).toHaveBeenCalledTimes(4)
  expect(requestAnimationFrame).not.toHaveBeenCalled()
})

it('鼠标移动合并为单帧视差，不重画星尘，不启动循环，触摸无影响', () => {
  act(() => root.render(<Sky />))
  const [far, near] = Array.from(host.querySelectorAll<HTMLElement>('.sky-layer'))
  context.fillRect.mockClear()
  window.dispatchEvent(Object.assign(new MouseEvent('pointermove'), { pointerType: 'touch' }))
  expect(frame).toBeUndefined()
  mouse()
  mouse()
  expect(requestAnimationFrame).toHaveBeenCalledTimes(1)
  flushFrame()
  expect(frame).toBeUndefined()
  expect(near.style.transform).toContain('-10px')
  expect(far.style.transform).toContain('-3.5px')
  window.dispatchEvent(new Event('blur'))
  expect(near.style.transform).toBe('')
  expect(context.fillRect).not.toHaveBeenCalled()
})

it('隐藏和离屏时标记暂停，减少动态、卸载时取消指针更新', () => {
  const hidden = vi.spyOn(document, 'hidden', 'get')
  act(() => root.render(<Sky />))
  const sky = host.querySelector('.sky')!
  mouse()
  expect(frame).toBeDefined()
  intersect([{ isIntersecting: false }])
  expect(frame).toBeUndefined()
  expect(sky.hasAttribute('data-paused')).toBe(true)
  hidden.mockReturnValue(true)
  intersect([{ isIntersecting: true }])
  mouse()
  expect(frame).toBeUndefined()
  expect(sky.hasAttribute('data-paused')).toBe(true)
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  expect(sky.hasAttribute('data-paused')).toBe(false)
  mouse()
  motion.matches = true
  motion.dispatchEvent(new Event('change'))
  mouse()
  expect(frame).toBeUndefined()
  motion.matches = false
  mouse()
  expect(frame).toBeDefined()
  act(() => root.render(null))
  mouse()
  expect(frame).toBeUndefined()
})
