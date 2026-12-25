// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { newGame } from './game'
import { TrophyCelebration, TrophyPage } from './TrophyPage'
import { update, useSession } from './session'

let host: HTMLDivElement
let root: ReturnType<typeof createRoot>
const original = {
  showModal: HTMLDialogElement.prototype.showModal,
  close: HTMLDialogElement.prototype.close,
  animate: HTMLElement.prototype.animate,
}
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  update({ ...useSession.getInitialState(), game: newGame(), owned: [], sound: false })
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  HTMLDialogElement.prototype.showModal = original.showModal
  HTMLDialogElement.prototype.close = original.close
  HTMLElement.prototype.animate = original.animate
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const scene = () => document.querySelector<HTMLDialogElement>('dialog[open]')

it('组合目标从陈列架进入，呈现每种包的实际进度，关闭后归还焦点', () => {
  const game = newGame()
  game.opened = 130
  game.openedByPack.basic = 120
  game.openedByPack.mix = 10
  update({ game })
  act(() => root.render(<TrophyPage />))
  const button = host.querySelector<HTMLButtonElement>('.trophy-piece[aria-label^="全席乐团"]')!
  const figure = button.querySelector<HTMLElement>('.award-source')!
  act(() => button.click())
  expect(figure.style.visibility).toBe('hidden')
  expect(scene()?.querySelector('.trophy-meter')?.getAttribute('aria-valuenow')).toBe('1')
  expect(scene()?.querySelectorAll('.award-parts li')).toHaveLength(17)
  expect(scene()?.textContent).toContain('合辑包 10/100')
  act(() => { scene()!.dispatchEvent(new Event('cancel', { cancelable: true })) })
  expect(figure.style.visibility).toBe('')
  expect(document.activeElement).toBe(button)
  expect(scene()).toBeNull()
})

it('多枚合并为一次演出，选择另一枚时延长展示，跳过不改变任何奖杯或经验', () => {
  const game = newGame()
  game.trophies = ['warmup', 'ten']
  game.xp = 20
  update({ game, trophyCelebration: game.trophies })
  act(() => root.render(<TrophyCelebration />))
  const list = scene()!.querySelectorAll<HTMLButtonElement>('.award-choices button')
  expect(list).toHaveLength(2)
  act(() => list[1].click())
  act(() => vi.advanceTimersByTime(6000))
  expect(scene()?.querySelector('h2')?.textContent).toBe('第一张合辑')
  act(() => scene()!.querySelector<HTMLButtonElement>('.award-return')!.click())
  expect(scene()).toBeNull()
  expect(useSession.getState().trophyCelebration).toEqual([])
  expect(useSession.getState().game).toMatchObject({ xp: 20, trophies: ['warmup', 'ten'] })
})

it('未交互时自动收起，重新挂载不会重播存档中已有的奖杯', () => {
  const game = newGame()
  game.trophies = ['warmup']
  update({ game, trophyCelebration: ['warmup'] })
  act(() => root.render(<TrophyCelebration />))
  expect(scene()?.textContent).toContain('唱针落下')
  act(() => vi.advanceTimersByTime(5100))
  act(() => root.render(<TrophyCelebration key="again" />))
  expect(scene()).toBeNull()
})

it('入场途中连点关闭只触发一次回程，动画完成事件缺失也能退出', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const animate = vi.fn(() => ({ cancel: vi.fn() }))
  HTMLElement.prototype.animate = animate as unknown as typeof HTMLElement.prototype.animate
  update({ trophyCelebration: ['warmup'] })
  act(() => root.render(<TrophyCelebration />))
  const close = scene()!.querySelector<HTMLButtonElement>('.award-close')!
  act(() => { close.click(); close.click() })
  expect(animate).toHaveBeenCalledTimes(2)
  expect(scene()?.classList.contains('is-leaving')).toBe(true)
  act(() => vi.advanceTimersByTime(500))
  expect(scene()).toBeNull()
})
