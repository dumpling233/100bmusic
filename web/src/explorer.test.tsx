// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Explorer } from './Explorer'
import { newGame } from './game'
import { update, useSession, openPack } from './session'

vi.mock('./session', async (original) => ({
  ...(await original<typeof import('./session')>()),
  openPack: vi.fn(),
}))

let root: Root
const onMarket = vi.fn()
const host = document.createElement('div')
const foil = () => host.querySelector<HTMLButtonElement>('.foil')!
const slots = () => Array.from(host.querySelectorAll<HTMLButtonElement>('.mini'))
function pointer(type: string, x: number, y: number) {
  const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 })
  Object.assign(event, { isPrimary: true, pointerId: 1, pointerType: 'touch' })
  act(() => { foil().dispatchEvent(event) })
}
function click(el: HTMLElement) {
  act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })) })
}

beforeEach(() => {
  onMarket.mockClear()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  document.body.append(host)
  update({ ...useSession.getInitialState(), game: newGame(), owned: [], sound: false })
  root = createRoot(host)
  act(() => root.render(<Explorer viewLibrary={vi.fn()} viewTopics={vi.fn()} onMarket={onMarket} />))
  foil().setPointerCapture = vi.fn()
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  update(useSession.getInitialState())
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

it('库存仅显示持有的包，切换和切换后的自动补位均不消耗库存', () => {
  expect(slots()).toHaveLength(1)
  const game = newGame()
  game.stock.rare = 1
  act(() => update({ game }))
  expect(slots()).toHaveLength(2)
  click(slots()[1])
  expect(foil().ariaLabel).toBe('打开蓝调包')
  act(() => update({ game: newGame() }))
  expect(foil().ariaLabel).toBe('打开基础包')
  expect(openPack).not.toHaveBeenCalled()
  click(host.querySelector('.stock-actions button')!)
  expect(openPack).toHaveBeenCalledWith(660, 'all')
})

it('仅轻点或横划越过阈值时开启一次，松手后的合成点击不能再开', () => {
  pointer('pointerdown', 90, 10)
  pointer('pointermove', 42, 12)
  expect(openPack).not.toHaveBeenCalled()
  pointer('pointermove', 35, 13)
  expect(openPack).toHaveBeenCalledExactlyOnceWith(660, 1)
  pointer('pointerup', 30, 14)
  click(foil())
  expect(openPack).toHaveBeenCalledTimes(1)
  pointer('pointerdown', 76, 12)
  pointer('pointerup', 76, 12)
  click(foil())
  expect(openPack).toHaveBeenCalledTimes(2)
})

it('短划、纵向滚动及系统取消不会误拆，忙碌时不接受新操作', () => {
  for (const [x, y] of [[54, 1], [70, 120]]) {
    pointer('pointerdown', 0, 0)
    pointer('pointermove', x, y)
    pointer('pointerup', x, y)
    click(foil())
  }
  pointer('pointerdown', 0, 0)
  pointer('pointercancel', 1, 1)
  click(foil())
  act(() => update({ busy: true }))
  click(foil())
  expect(openPack).not.toHaveBeenCalled()
})

it('空库存可直达独立市场，左右键不再切换卡包', () => {
  const game = newGame()
  game.stock.basic = 0
  act(() => update({ game }))
  expect(slots()).toHaveLength(0)
  click(host.querySelector('.empty-pack')!)
  expect(onMarket).toHaveBeenCalledOnce()
  expect(host.querySelector('.stock-actions')).toBeNull()
  expect(foil()).toBeNull()
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })) })
  expect(useSession.getState().pack).toBe('basic')
  expect(openPack).not.toHaveBeenCalled()
})

it('底部数量合计所有包种，选中非基础包也能全部打开，录音专题不出现全开', () => {
  const game = newGame()
  game.stock.rare = 3
  game.stock.mix = 2
  act(() => update({ game, pack: 'rare' }))
  const all = host.querySelector<HTMLButtonElement>('.open-stock')!
  expect(all.ariaLabel).toBe('打开所有包，剩余 15 包')
  expect(foil().ariaLabel).toBe('打开蓝调包')
  click(all)
  expect(openPack).toHaveBeenCalledExactlyOnceWith(660, 'all')
  act(() => update({ pack: 'theme' }))
  expect(host.querySelector('.open-stock')).toBeNull()
  expect(host.querySelector('.game-tools')?.textContent).not.toMatch(/市场|补给|奖杯/)
})
