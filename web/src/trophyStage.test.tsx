// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { newGame } from './game'
import { clearNotifications, useNotifications } from './notifications'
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
  clearNotifications()
  update({ ...useSession.getInitialState(), game: newGame(), owned: [], sound: false })
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  clearNotifications()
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
  expect(scene()?.querySelector('.award-reward')).toBeNull()
  expect(scene()?.querySelector('.award-rays')).toBeNull()
  expect(scene()?.querySelector('.award-sparks')).toBeNull()
  expect(useNotifications.getState().items).toHaveLength(0)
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
  expect(scene()?.querySelector('.award-reward')).toBeNull()
  // 批量颁奖通过顶部统一悬浮通知播报合计经验，而非舞台内常驻标签
  expect(useNotifications.getState().items).toHaveLength(1)
  expect(useNotifications.getState().items[0]).toMatchObject({
    kind: 'trophy',
    detail: '+4 XP',
  })
  expect(useNotifications.getState().items[0].title).toContain('获得奖杯')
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
  expect(scene()?.querySelector('.award-reward')).toBeNull()
  expect(useNotifications.getState().items).toHaveLength(1)
  expect(useNotifications.getState().items[0]).toMatchObject({
    kind: 'trophy',
    title: '获得奖杯 · 唱针落下',
    detail: '+1 XP',
  })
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

it('点击奖杯卡打开与收起时卡片壳体与 3D 奖杯同步整体一镜到底并完整还原源卡', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const finishCallbacks: Array<() => void> = []
  const animate = vi.fn(function (this: HTMLElement) {
    const anim = {
      cancel: vi.fn(),
      set onfinish(cb: (() => void) | null) {
        if (cb) finishCallbacks.push(cb)
      },
    }
    return anim
  })
  HTMLElement.prototype.animate = animate as unknown as typeof HTMLElement.prototype.animate

  const game = newGame()
  game.trophies = ['warmup']
  update({ game })
  act(() => root.render(<TrophyPage />))

  const button = host.querySelector<HTMLButtonElement>('.trophy-piece.won')!
  const source = button.querySelector<HTMLElement>('.award-source')!
  button.style.setProperty('--rx', '3deg')
  button.style.setProperty('--ry', '-4deg')

  const rect = (left: number, top: number, width: number, height: number): DOMRect =>
    ({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON: () => {},
    }) as DOMRect

  vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(rect(40, 260, 140, 190))
  vi.spyOn(source, 'getBoundingClientRect').mockReturnValue(rect(56, 290, 108, 108))
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this === button) return rect(40, 260, 140, 190)
    if (this === source) return rect(56, 290, 108, 108)
    if (this.classList.contains('award-scene')) return rect(420, 120, 432, 560)
    if (this.classList.contains('award-slot')) return rect(514, 180, 244, 244)
    return rect(0, 0, 0, 0)
  })

  act(() => button.click())

  const dlg = scene()!
  expect(dlg).toBeTruthy()
  expect(dlg.classList.contains('has-shell-morph')).toBe(true)
  expect(button.classList.contains('is-stage-origin')).toBe(true)
  expect(button.style.getPropertyValue('--rx')).toBe('')
  expect(source.style.visibility).toBe('hidden')
  // 入场同步驱动 award-figure + award-shell 两层一镜到底动画
  expect(animate).toHaveBeenCalledTimes(2)

  // 点击返回奖杯架，同步驱动退场一镜到底动画
  act(() => dlg.querySelector<HTMLButtonElement>('.award-return')!.click())
  expect(dlg.classList.contains('is-leaving')).toBe(true)
  expect(dlg.classList.contains('is-shell-returning')).toBe(true)
  expect(animate).toHaveBeenCalledTimes(4)

  // 落点完成后原卡与奖杯可见性及焦点完整恢复
  act(() => {
    for (const cb of finishCallbacks) cb()
  })
  expect(scene()).toBeNull()
  expect(button.classList.contains('is-stage-origin')).toBe(false)
  expect(source.style.visibility).toBe('')
  expect(document.activeElement).toBe(button)
})
