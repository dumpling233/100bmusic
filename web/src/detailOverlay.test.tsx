// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DetailOverlay, originFromElement } from './DetailOverlay'

let root: Root
let host: HTMLDivElement
let trigger: HTMLButtonElement
let card: HTMLDivElement
let media: EventTarget & { matches: boolean }
let origin: ReturnType<typeof originFromElement>
const overlay = () => host.querySelector<HTMLElement>('.detail-overlay')
const state = () => overlay()?.dataset.state
const stage = () => host.querySelector<HTMLElement>('.detail-flip-stage')!

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  media = Object.assign(new EventTarget(), { matches: false })
  vi.stubGlobal('matchMedia', () => media)
  host = document.createElement('div')
  trigger = document.createElement('button')
  card = document.createElement('div')
  card.className = 'music-card'
  trigger.append(card)
  document.body.append(trigger, host)
  const measure = HTMLElement.prototype.getBoundingClientRect
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this === card) return new DOMRect(30, 60, 120, 170)
    if (this.classList.contains('detail-flip-stage')) return new DOMRect(110, 120, 620, 500)
    return measure.call(this)
  })
  origin = originFromElement(trigger)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  trigger.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function render(open: boolean, label = '录音室版') {
  act(() => root.render(
    <DetailOverlay open={open} title="详情" origin={origin} heroFront={<span>{label}</span>} close={vi.fn()}>
      <button className="switch-version">{label}</button>
    </DetailOverlay>,
  ))
}

function advance(ms: number) {
  act(() => { vi.advanceTimersByTime(ms) })
}

function finishTransform(el: HTMLElement) {
  const event = Object.assign(new Event('transitionend', { bubbles: true }), { propertyName: 'transform' })
  act(() => { el.dispatchEvent(event) })
}

it('起飞前立即关闭无中心闪帧，重复打开后仍可恢复原焦点', () => {
  trigger.focus()
  render(true)
  render(false)
  expect(overlay()).toBeNull()
  expect(card.dataset.heroSource).toBeUndefined()
  render(true)
  advance(40)
  finishTransform(stage())
  expect(document.activeElement).toBe(host.querySelector('.close'))
  render(false)
  advance(40)
  finishTransform(stage())
  expect(document.activeElement).toBe(trigger)
  advance(600)
  expect(overlay()).toBeNull()
})

it('翻面中关闭直接反向，拦截底层操作直到舞台自身的过渡结束', () => {
  render(true)
  advance(40)
  expect(state()).toBe('flipping-in')
  render(false)
  expect(state()).toBe('closing')
  expect(overlay()?.dataset.modalOpen).toBe('true')
  expect(stage().hasAttribute('inert')).toBe(true)
  finishTransform(host.querySelector('.detail-sheet')!)
  expect(state()).toBe('closing')
  finishTransform(stage())
  expect(overlay()).toBeNull()
  expect(card.dataset.heroSource).toBeUndefined()
})

it('切换录音版本后沿原卡返回，来源消失时原地淡出', () => {
  render(true)
  advance(40)
  finishTransform(stage())
  render(true, '现场版')
  expect(host.querySelector('.switch-version')?.textContent).toBe('现场版')
  render(false, '现场版')
  expect(host.querySelector('.detail-hero-card')?.textContent).toBe('录音室版')
  advance(40)
  finishTransform(stage())

  render(true)
  advance(40)
  finishTransform(stage())
  trigger.remove()
  render(false)
  expect(state()).toBe('closing')
  expect(host.querySelector('.detail-hero-card')).toBeNull()
  expect(card.dataset.heroSource).toBeUndefined()
  advance(240)
  expect(overlay()).toBeNull()
})

it('在过渡途中开启减少动态效果立即落地，后续开关均不再隐藏原卡', () => {
  render(true)
  advance(40)
  media.matches = true
  act(() => { media.dispatchEvent(new Event('change')) })
  expect(state()).toBe('open')
  expect(card.dataset.heroSource).toBeUndefined()
  render(false)
  expect(overlay()).toBeNull()
  render(true)
  expect(state()).toBe('open')
  expect(card.dataset.heroSource).toBeUndefined()
  expect(host.querySelector('.detail-hero-front')).toBeNull()
})

it('Tab 与 Shift+Tab 在详情控件间循环，关闭后交还触发按钮', () => {
  media.matches = true
  render(true)
  const close = host.querySelector<HTMLButtonElement>('.close')!
  const last = host.querySelector<HTMLButtonElement>('.switch-version')!
  for (const button of [close, last]) {
    Object.defineProperty(button, 'getClientRects', { value: () => [new DOMRect(0, 0, 50, 40)] })
  }
  const tab = (shiftKey = false) => window.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Tab', shiftKey, cancelable: true }),
  )
  expect(document.activeElement).toBe(close)
  expect(tab(true)).toBe(false)
  expect(document.activeElement).toBe(last)
  expect(tab()).toBe(false)
  expect(document.activeElement).toBe(close)
  render(false)
  expect(document.activeElement).toBe(trigger)
})
