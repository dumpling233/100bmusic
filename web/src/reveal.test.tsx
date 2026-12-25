// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import data from '../public/catalog.json'
import { parseCatalog } from './library'
import { newGame } from './game'
import { Reveal, flipIntervalMs } from './Reveal'
import { update, useSession } from './session'

const batch = parseCatalog(data)
  .slice(0, 4)
  .map((record) => ({ record, rarity: 'R' as const }))
const home = vi.fn()
const library = vi.fn()
const listen = vi.fn()
const listenMelody = vi.fn()
let host: HTMLElement
let root: ReturnType<typeof createRoot>

function render(overlayOpen = false, inRoom = true) {
  act(() =>
    root.render(
      <Reveal
        overlayOpen={overlayOpen}
        inRoom={inRoom}
        home={home}
        listen={listen}
        listenMelody={listenMelody}
        library={library}
      />,
    ),
  )
}

function click(selector: string) {
  act(() => host.querySelector<HTMLButtonElement>(selector)!.click())
}

const order = '.play-order'
const fronts = () => [...host.querySelectorAll('.turn')].map((n) => n.getAttribute('data-front') === 'true')
const actionTexts = () =>
  [...host.querySelectorAll('.reveal-actions button')].map((n) => n.textContent?.trim())
const advance = (ms = 900) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('scrollTo', vi.fn())
  host = document.createElement('section')
  document.body.append(host)
  root = createRoot(host)
  update({
    batch,
    quantity: 1,
    openedAll: false,
    game: newGame(),
    busy: false,
    pack: 'basic',
    sound: false,
    receipt: { xp: 8, level: 1, levelUps: 0, trophies: [], achievements: ['初次入藏'] },
  })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  home.mockClear()
  library.mockClear()
  listen.mockReset()
  listenMelody.mockReset()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('普通/专题开包采用宽敞平铺模式，无扇形切换与消息浮层，翻完变为查看图鉴与返回', () => {
  const initial = useSession.getState()
  render(false, false)
  expect(host.querySelector('main')?.getAttribute('data-view-mode')).toBe('grid')
  expect(host.querySelector('.reveal-mode-switch, .fan-stage, .reveal-toast, .reveal-bar, .saved, .card-play')).toBeNull()
  expect(actionTexts()).toEqual(['顺序翻开', '全部翻开'])

  click('[aria-label="翻开第 2 张卡"]')
  expect(actionTexts()).toEqual(['继续翻开', '全部翻开'])
  click(order)
  expect(fronts()).toEqual([true, true, false, false])
  expect(actionTexts()).toEqual(['暂停翻开', '全部翻开'])
  advance(500)
  click(order)
  advance(500)
  expect(fronts()).toEqual([true, true, true, false])
  click(order)
  expect(fronts()).toEqual([true, true, true, true])
  expect(actionTexts()).toEqual(['查看图鉴', '返回主页'])
  expect(host.querySelector(order)).toBeNull()
  expect(host.querySelector('.card-play')).toBeNull()
  expect(useSession.getState()).toBe(initial)

  click('.reveal-actions .secondary')
  expect(library).toHaveBeenCalledWith(false)
  click('.reveal-actions .cta')
  expect(home).toHaveBeenCalledTimes(1)
})

it('弹窗暂停顺序翻开，全部翻开取消剩余定时器，点卡片进入详情查看与试听', () => {
  const melody = { id: 1, seed: 5, rarity: 'N' as const, collectedAt: 1, favorite: false }
  update({
    batch: [batch[0], { melody, rarity: 'N' as const }],
  })
  render(false, true)
  click(order)
  render(true, true)
  render(false, true)
  advance()
  expect(fronts()).toEqual([true, false])
  click('.flip-all')
  advance()
  expect(fronts()).toEqual([true, true])
  expect(actionTexts()).toEqual(['查看图鉴', '返回收藏室'])
  expect(host.querySelector('.card-play')).toBeNull()

  const faces = host.querySelectorAll<HTMLElement>('.face-clickable')
  expect(faces[0]).toBeInstanceOf(HTMLButtonElement)
  expect(faces[0].getAttribute('aria-label')).toContain(batch[0].record.title)
  act(() => faces[0].click())
  expect(listen).toHaveBeenCalledWith(batch[0].record, faces[0])
  act(() => faces[1].click())
  expect(listenMelody).toHaveBeenCalledWith(melody, faces[1])
  click('.reveal-actions .cta')
  expect(home).toHaveBeenCalledTimes(1)
})

it('单张卡包不展示顺序翻开，页面关闭时清除待执行的翻卡定时器', () => {
  update({ batch: batch.slice(0, 1) })
  render()
  expect(host.querySelector(order)).toBeNull()
  expect(actionTexts()).toEqual(['全部翻开'])
  act(() => update({ batch }))
  click(order)
  expect(vi.getTimerCount()).toBeGreaterThan(0)
  act(() => root.render(null))
  expect(vi.getTimerCount()).toBe(0)
})

it('批量开包平铺入场后按舒缓节奏逐张顺序翻开，未翻远端卡片惰性不挂载正面，翻完后退回扁平 2D 释放 3D 层', () => {
  const records = parseCatalog(data).slice(0, 8)
  update({
    openedAll: true,
    quantity: 4,
    batch: records.map((record) => ({ record, rarity: 'R' as const })),
  })
  render(false, false)
  expect(host.querySelector('main')?.classList.contains('dense-cards')).toBe(true)
  expect(host.querySelector('main')?.getAttribute('data-view-mode')).toBe('grid')
  expect(host.querySelector('.reveal-mode-switch, .fan-stage, .reveal-toast, .reveal-bar, .saved, .card-play')).toBeNull()

  // 初始全部覆盖且仅预热前 2 张正面（后 6 张不挂载重型正面 DOM）
  expect(fronts()).toEqual(Array(8).fill(false))
  expect(host.querySelectorAll('.face')).toHaveLength(2)
  expect(actionTexts()).toEqual(['顺序翻开', '全部翻开'])

  // 错峰入场完成后自动开始逐张翻开
  advance(400)
  expect(fronts()[0]).toBe(true)
  expect(fronts()[7]).toBe(false)
  expect(host.querySelector('.dealt-slot[data-slot-id="0"]')?.getAttribute('data-flipping')).toBe('true')
  expect(actionTexts()).toEqual(['暂停翻开', '全部翻开'])

  // 暂停后不再继续自动翻开
  click(order)
  const pausedCount = fronts().filter(Boolean).length
  advance(800)
  expect(fronts().filter(Boolean)).toHaveLength(pausedCount)
  // 第 1 张翻开落地后自动展平为 2D（data-settled="true"）并卸载卡背释放 GPU 层
  expect(host.querySelector('.dealt-slot[data-slot-id="0"]')?.getAttribute('data-settled')).toBe('true')
  expect(host.querySelector('.dealt-slot[data-slot-id="0"] .back')).toBeNull()
  expect(actionTexts()).toEqual(['继续翻开', '全部翻开'])

  // 继续后按舒缓节拍（420ms）逐张翻完
  click(order)
  for (let i = 0; i < 6; i++) advance(430)
  expect(fronts()).toEqual(Array(8).fill(true))
  expect(actionTexts()).toEqual(['查看图鉴', '返回主页'])
  // 等待翻卡结算与共享 Canvas VFX 自然淡出停帧，确认零遗留定时器
  advance(1800)
  expect(vi.getTimerCount()).toBe(0)
})

it('超 60 张批量开包按页平铺展示 60 张，全部翻开跳过视口外卡片 3D 动画并支持翻页查看', () => {
  const records = parseCatalog(data).slice(0, 61)
  const melody = { id: 1, seed: 5, rarity: 'N' as const, collectedAt: 1, favorite: false }
  update({
    openedAll: true,
    quantity: 18,
    batch: [
      ...records.map((record) => ({ record, rarity: 'R' as const })),
      { melody, rarity: 'N' as const },
    ],
  })
  const snapshot = useSession.getState()
  render(false, false)
  expect(host.querySelector('main')?.getAttribute('data-view-mode')).toBe('grid')
  expect(fronts()).toHaveLength(60)
  expect(host.querySelector('.reveal-progress-count')?.textContent).toBe('0/60')
  // 惰性正面挂载：60 张未翻时仅预热前 2 张正面
  expect(host.querySelectorAll('.face')).toHaveLength(2)
  expect(host.querySelector('.record-pages button:first-child:disabled')).toBeTruthy()

  click('.flip-all')
  expect(fronts()).toEqual(Array(60).fill(true))
  expect(actionTexts()).toEqual(['查看图鉴', '返回主页'])

  click('.record-pages button:last-child')
  expect(host.querySelector('.record-pages span')?.textContent).toBe('2 / 2')
  expect(fronts()).toEqual([false, false])
  advance(400)
  advance(450)
  expect(fronts()).toEqual([true, true])

  const faces = host.querySelectorAll<HTMLElement>('.face-clickable')
  act(() => faces[0].click())
  expect(listen).toHaveBeenCalledWith(records[60], faces[0])
  act(() => faces[1].click())
  expect(listenMelody).toHaveBeenCalledWith(melody, faces[1])
  expect(useSession.getState()).toBe(snapshot)
})

it('右箭头跳过已翻卡，Esc 返回主页，弹窗打开时拦截快捷键', () => {
  function press(key: string, opts: KeyboardEventInit = {}) {
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key, ...opts }))
    })
  }
  render(false, false)
  click('[aria-label="翻开第 2 张卡"]')
  press('ArrowRight')
  press('ArrowRight', { repeat: true })
  press('ArrowRight', { altKey: true })
  render(true, false)
  press('ArrowRight')
  press('Escape')
  expect(fronts()).toEqual([true, true, false, false])
  expect(home).not.toHaveBeenCalled()
  render(false, false)
  press('ArrowRight')
  press('ArrowRight')
  expect(fronts()).toEqual([true, true, true, true])
  press('Escape')
  expect(home).toHaveBeenCalledTimes(1)
})

it('平铺顺序翻开节奏更舒缓（普通 420ms / 批量 320-360ms，SR+ 渐进停顿）且实时滚动跟随下方正在翻开的卡片', () => {
  expect(flipIntervalMs('R', 5, false)).toBe(420)
  expect(flipIntervalMs('R', 16, true)).toBe(360)
  expect(flipIntervalMs('R', 40, true)).toBe(320)
  expect(flipIntervalMs('SR', 5, false)).toBeGreaterThanOrEqual(560)
  expect(flipIntervalMs('SSR', 5, false)).toBeGreaterThanOrEqual(700)
  expect(flipIntervalMs('SEC', 5, false)).toBeGreaterThanOrEqual(940)

  const scrollSpy = vi.fn()
  vi.stubGlobal('scrollTo', scrollSpy)
  vi.stubGlobal('innerHeight', 800)

  const records = parseCatalog(data).slice(0, 6)
  update({
    openedAll: true,
    quantity: 3,
    batch: [
      { record: records[0], rarity: 'SSR' },
      { record: records[1], rarity: 'R' },
      { record: records[2], rarity: 'SEC' },
      { record: records[3], rarity: 'R' },
      { record: records[4], rarity: 'R' },
      { record: records[5], rarity: 'R' },
    ],
  })
  render(false, false)

  // 模拟第 3 张（索引 2）位于屏幕底部视口外，检验批量自动翻到该卡时自动平滑滚动跟随
  const rectSpy = vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains('dealt-slot')) {
        const idx = Number(this.dataset.slotId ?? 0)
        return new DOMRect(20, 120 + idx * 340, 175, 250)
      }
      return new DOMRect(0, 0, 0, 0)
    })

  try {
    scrollSpy.mockClear()
    // 入场后自动翻第 1 张 SSR
    advance(400)
    expect(fronts()).toEqual([true, false, false, false, false, false])
    // 450ms 时仍处于 SSR 赏析停顿，不抢翻第 2 张
    advance(450)
    expect(fronts()).toEqual([true, false, false, false, false, false])
    // 达到 SSR 720ms 节拍后翻开第 2 张 R（位于视口下沿外，应触发平滑跟随滚动！）
    advance(300)
    expect(fronts()).toEqual([true, true, false, false, false, false])
    advance(30)
    expect(scrollSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        top: expect.any(Number),
        behavior: 'smooth',
      }),
    )
    const callArg = scrollSpy.mock.calls.at(-1)![0] as { top: number }
    expect(callArg.top).toBeGreaterThan(0)
  } finally {
    rectSpy.mockRestore()
  }
})
