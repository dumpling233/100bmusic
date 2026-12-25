// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import data from '../public/catalog.json'
import { parseCatalog } from './library'
import { newGame } from './game'
import { Reveal, flipIntervalMs, getFanWindow } from './Reveal'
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

it('普通/专题开包仅展示卡片与下方两个翻开按钮，无消息浮层与圆形试听按钮，翻完变为查看图鉴与返回', () => {
  const initial = useSession.getState()
  render(false, false)
  expect(host.querySelector('.reveal-toast, .reveal-bar, .saved, .card-play')).toBeNull()
  expect(actionTexts()).toEqual(['顺序翻开', '全部翻开'])

  click('[aria-label="翻开第 2 张卡"]')
  expect(actionTexts()).toEqual(['继续翻开', '全部翻开'])
  click(order)
  expect(fronts()).toEqual([true, true, false, false])
  expect(actionTexts()).toEqual(['暂停翻开', '全部翻开'])
  advance()
  click(order)
  advance()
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

it('批量开包先覆盖入场再逐张自动翻开，下方同样只有顺序翻开与全部翻开，翻完切换为查看图鉴与返回主页', () => {
  const records = parseCatalog(data).slice(0, 8)
  update({
    openedAll: true,
    quantity: 4,
    batch: records.map((record) => ({ record, rarity: 'R' as const })),
  })
  render(false, false)
  expect(host.querySelector('main')?.classList.contains('dense-cards')).toBe(true)
  expect(host.querySelector('.reveal-toast, .reveal-bar, .saved, .card-play')).toBeNull()
  // 初始全部覆盖等待入场动画完成
  expect(fronts()).toEqual(Array(8).fill(false))
  expect(actionTexts()).toEqual(['顺序翻开', '全部翻开'])

  // 错峰入场完成后自动开始逐张翻开
  advance(400)
  expect(fronts()[0]).toBe(true)
  expect(fronts()[7]).toBe(false)
  expect(actionTexts()).toEqual(['暂停翻开', '全部翻开'])

  // 暂停后不再继续自动翻开
  click(order)
  const pausedCount = fronts().filter(Boolean).length
  advance(500)
  expect(fronts().filter(Boolean)).toHaveLength(pausedCount)
  expect(actionTexts()).toEqual(['继续翻开', '全部翻开'])

  // 继续后按清脆节奏自动翻到最后一张并切换为结果按钮，短暂停留后 FLIP 展开为宽敞平铺总览
  click(order)
  for (let i = 0; i < 6; i++) advance(240)
  expect(fronts()).toEqual(Array(8).fill(true))
  expect(actionTexts()).toEqual(['查看图鉴', '返回主页'])
  expect(host.querySelector('main')?.getAttribute('data-view-mode')).toBe('fan')
  advance(700)
  expect(host.querySelector('main')?.getAttribute('data-view-mode')).toBe('grid')
  // 等待共享 Canvas VFX 粒子自然淡出并自动停帧，确认零遗留定时器
  advance(1800)
  expect(vi.getTimerCount()).toBe(0)
})

it('超 60 张批量开包在扇形模式严格窗口化（最多 8 张 DOM 卡），全部翻开一镜到底切入 60 张平铺总览并支持翻页查看', () => {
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
  // 扇形堆叠默认窗口化：60 张一页仅挂载 8 张 DOM 卡片保障 60fps
  expect(host.querySelector('main')?.getAttribute('data-view-mode')).toBe('fan')
  expect(fronts()).toHaveLength(8)
  expect(host.querySelector('.reveal-progress-count')?.textContent).toBe('1/60')
  expect(host.querySelector('.record-pages button:first-child:disabled')).toBeTruthy()
  click('.flip-all')
  // 全部翻开立即切换至宽敞平铺总览展示本页全部 60 张
  expect(host.querySelector('main')?.getAttribute('data-view-mode')).toBe('grid')
  expect(fronts()).toEqual(Array(60).fill(true))
  expect(actionTexts()).toEqual(['查看图鉴', '返回主页'])

  click('.record-pages button:last-child')
  expect(host.querySelector('.record-pages span')?.textContent).toBe('2 / 2')
  expect(fronts()).toEqual([false, false])
  advance(400)
  advance(260)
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

it('顺序翻开按稀有度节奏变速（N/UC/R 轻快 ~240ms，SR+ 停顿赏析），高阶卡背展示柔光悬念环', () => {
  expect(flipIntervalMs('R', 5, false)).toBe(240)
  expect(flipIntervalMs('SR', 5, false)).toBeGreaterThanOrEqual(500)
  expect(flipIntervalMs('SSR', 5, false)).toBeGreaterThanOrEqual(550)
  expect(flipIntervalMs('SEC', 5, false)).toBeGreaterThanOrEqual(680)

  const records = parseCatalog(data).slice(0, 3)
  update({
    openedAll: false,
    batch: [
      { record: records[0], rarity: 'SSR' },
      { record: records[1], rarity: 'R' },
      { record: records[2], rarity: 'SEC' },
    ],
  })
  render(false, false)

  // 顶张为高阶 SSR 卡，未翻开前展示低开销悬念光环
  expect(host.querySelector('.dealt-slot[data-fan-rel="0"]')?.getAttribute('data-suspense')).toBe('high')
  expect(host.querySelector('.dealt-slot[data-fan-rel="0"] .card-suspense-aura')).toBeTruthy()

  // 启动顺序翻开：立即翻开第 1 张 SSR
  click(order)
  expect(fronts()).toEqual([true, false, false])
  // 260ms 时仍处于 SSR 赏析停顿，不应抢翻第 2 张
  advance(260)
  expect(fronts()).toEqual([true, false, false])
  // 达到 SSR 节拍后翻开第 2 张 R
  advance(360)
  expect(fronts()).toEqual([true, true, false])
  // R 卡节拍轻快（240ms），翻开第 3 张 SEC
  advance(250)
  expect(fronts()).toEqual([true, true, true])
  expect(actionTexts()).toEqual(['查看图鉴', '返回主页'])
  // 终章为高阶 SEC，稍作停留后自动展开为平铺总览
  advance(920)
  expect(host.querySelector('main')?.getAttribute('data-view-mode')).toBe('grid')
})

it('扇形堆叠支持左右滑动翻卡与翻阅、点卡进入详情，以及 扇形↔平铺 FLIP 切换（尊重减少动态效果）', () => {
  const animateMock = vi.fn(() => ({ cancel: vi.fn() }) as unknown as Animation)
  const origAnimate = HTMLElement.prototype.animate
  HTMLElement.prototype.animate = animateMock as unknown as typeof HTMLElement.prototype.animate
  const rectSpy = vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains('dealt-slot')) {
        const idx = Number(this.dataset.slotId ?? 0)
        return new DOMRect(40 + idx * 30, 80, 220, 315)
      }
      if (this.classList.contains('dealt')) return new DOMRect(0, 60, 420, 380)
      return new DOMRect(0, 0, 0, 0)
    })

  try {
    render(false, false)
    const stage = host.querySelector<HTMLElement>('.fan-stage')!
    expect(host.querySelector('.reveal-progress-count')?.textContent).toBe('1/4')

    const swipe = (fromX: number, toX: number) => {
      act(() => {
        stage.dispatchEvent(
          Object.assign(new MouseEvent('pointerdown', { bubbles: true, clientX: fromX, clientY: 200 }), {
            pointerId: 1,
          }),
        )
        stage.dispatchEvent(
          Object.assign(new MouseEvent('pointermove', { bubbles: true, clientX: toX, clientY: 204 }), {
            pointerId: 1,
          }),
        )
        stage.dispatchEvent(
          Object.assign(new MouseEvent('pointerup', { bubbles: true, clientX: toX, clientY: 204 }), {
            pointerId: 1,
          }),
        )
      })
    }

    // 未翻开顶卡向左滑 -> 顺滑撕翻该卡
    swipe(240, 140)
    expect(fronts()).toEqual([true, false, false, false])

    // 点击已翻开的中心主卡 -> 一镜到底进入详情
    advance(200)
    const heroFace = host.querySelector<HTMLButtonElement>('.dealt-slot[data-fan-rel="0"] .face-clickable')!
    act(() => heroFace.click())
    expect(listen).toHaveBeenCalledWith(batch[0].record, heroFace)

    // 已翻开主卡向左滑 -> 推入左侧扇形弧，下一张卡滑至中央
    swipe(240, 140)
    expect(host.querySelector('.reveal-progress-count')?.textContent).toBe('2/4')
    // 向右滑 -> 翻回上一张已翻卡
    swipe(140, 240)
    expect(host.querySelector('.reveal-progress-count')?.textContent).toBe('1/4')

    // 切换 扇形 -> 平铺 触发合成层 FLIP 动画
    const modeButtons = [...host.querySelectorAll<HTMLButtonElement>('.reveal-mode-switch button')]
    expect(modeButtons.map((b) => b.textContent?.trim())).toEqual(['扇形', '平铺'])
    act(() => modeButtons[1].click())
    expect(host.querySelector('main')?.getAttribute('data-view-mode')).toBe('grid')
    expect(animateMock).toHaveBeenCalled()

    // 开启 prefers-reduced-motion 后切换回扇形跳过 FLIP 动画
    animateMock.mockClear()
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('prefers-reduced-motion: reduce'),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    act(() => modeButtons[0].click())
    expect(host.querySelector('main')?.getAttribute('data-view-mode')).toBe('fan')
    expect(animateMock).not.toHaveBeenCalled()
  } finally {
    HTMLElement.prototype.animate = origAnimate
    rectSpy.mockRestore()
  }
})

it('getFanWindow 在超大批次任意聚焦位始终严格限制 <= 8 张卡片并包含当前聚焦卡', () => {
  for (let pos = 0; pos < 60; pos++) {
    const { winStart, winEnd } = getFanWindow(60, pos)
    expect(winEnd - winStart).toBeLessThanOrEqual(8)
    expect(pos).toBeGreaterThanOrEqual(winStart)
    expect(pos).toBeLessThan(winEnd)
  }
  expect(getFanWindow(4, 2)).toEqual({ winStart: 0, winEnd: 4 })
  expect(getFanWindow(60, 10)).toEqual({ winStart: 7, winEnd: 15 })
})
