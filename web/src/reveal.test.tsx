// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import data from '../public/catalog.json'
import { parseCatalog } from './library'
import { newGame } from './game'
import { Reveal } from './Reveal'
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

  // 继续后自动翻到最后一张并切换为结果按钮
  click(order)
  for (let i = 0; i < 6; i++) advance(150)
  expect(fronts()).toEqual(Array(8).fill(true))
  expect(actionTexts()).toEqual(['查看图鉴', '返回主页'])
  expect(vi.getTimerCount()).toBe(0)
})

it('超 60 张批量开包按页分页展示，全部翻开可立即完成本页并支持翻页查看', () => {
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
  expect(fronts()).toHaveLength(60)
  expect(host.querySelector('.record-pages button:first-child:disabled')).toBeTruthy()
  click('.flip-all')
  expect(fronts()).toEqual(Array(60).fill(true))
  expect(actionTexts()).toEqual(['查看图鉴', '返回主页'])

  click('.record-pages button:last-child')
  expect(host.querySelector('.record-pages span')?.textContent).toBe('2 / 2')
  expect(fronts()).toEqual([false, false])
  advance(400)
  advance(250)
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
