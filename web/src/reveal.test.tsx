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
const again = vi.fn()
const supply = vi.fn()
const listen = vi.fn()
let host: HTMLElement
let root: ReturnType<typeof createRoot>

function render(overlayOpen = false, inRoom = true) {
  act(() =>
    root.render(
      <Reveal
        overlayOpen={overlayOpen}
        inRoom={inRoom}
        again={again}
        supply={supply}
        home={home}
        listen={listen}
        library={vi.fn()}
        showAlbum={vi.fn()}
        progress={[]}
      />,
    ),
  )
}

function click(selector: string) {
  act(() => host.querySelector<HTMLButtonElement>(selector)!.click())
}

const order = '.play-order'
const fronts = () => [...host.querySelectorAll('.turn')].map((n) => n.getAttribute('data-front') === 'true')
const advance = () =>
  act(() => {
    vi.advanceTimersByTime(900)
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
  again.mockReset()
  supply.mockReset()
  listen.mockReset()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('顺序翻开跳过已经手动翻开的卡，能暂停继续，全部翻完才展示本批勋章', () => {
  const initial = useSession.getState()
  render()
  click('[aria-label="翻开第 2 张卡"]')
  click(order)
  expect(fronts()).toEqual([true, true, false, false])
  advance()
  click(order)
  advance()
  expect(fronts()).toEqual([true, true, true, false])
  expect(host.querySelector('.new-medal')).toBeNull()
  click(order)
  expect(host.querySelector('.new-medal')?.textContent).toContain('初次入藏')
  expect(host.querySelector('.flip-count')?.textContent).toBe('4 / 4')
  expect(host.querySelector(order)).toBeNull()
  expect(useSession.getState()).toBe(initial)
})

it('弹窗暂停顺序翻开，全部翻开取消剩余定时器，奖励以浮层提示展示且可关闭和重新打开', () => {
  render()
  click(order)
  render(true)
  render()
  advance()
  expect(fronts()).toEqual([true, false, false, false])
  click(order)
  click('.actions .cta')
  advance()
  expect(fronts()).toEqual([true, true, true, true])
  expect(host.querySelectorAll('.reveal-toast .new-medal')).toHaveLength(1)
  click('.reveal-toast-close')
  expect(host.querySelector('.reveal-toast')).toBeNull()
  click('.reward-pill')
  expect(host.querySelector('.reveal-toast .new-medal')?.textContent).toContain('初次入藏')
  expect(host.querySelector('.reveal-back')?.textContent).toContain('返回收藏室')
  click('.reveal-back')
  expect(home).toHaveBeenCalledTimes(1)
})

it('单张不展示顺序翻开，页面关闭时清除待执行的翻卡与通知定时器', () => {
  update({ batch: batch.slice(0, 1) })
  render()
  expect(host.querySelector(order)).toBeNull()
  act(() => update({ batch }))
  click(order)
  expect(vi.getTimerCount()).toBeGreaterThan(0)
  act(() => root.render(null))
  expect(vi.getTimerCount()).toBe(0)
})

it('全部翻完后才显示库存操作，打开所有包不截断到十包，且顶部随时可返回主页', () => {
  const game = newGame()
  game.stock.basic = 17
  update({ game, batch: batch.slice(0, 1) })
  render(false, false)
  expect(host.querySelector('.repeat-actions')).toBeNull()
  expect(host.querySelector('.reveal-back')?.textContent).toContain('返回主页')
  click('.back')
  expect(host.querySelector('.batch-stock')?.textContent).toContain('剩余 17 包')
  expect(host.querySelector('.again-many')?.textContent).toContain('打开所有包')
  expect(host.querySelector('.again-many span')?.textContent).toBe('共 17 包')
  advance()
  expect(again).not.toHaveBeenCalled()
  click('.again-many')
  expect(again).toHaveBeenCalledWith('all')
  act(() => update({ game: { ...game, stock: { ...game.stock, basic: 2 } } }))
  expect(host.querySelector('.again-many span')?.textContent).toBe('共 2 包')
  click('.again-many')
  expect(again).toHaveBeenLastCalledWith('all')
  act(() => update({ game: { ...game, stock: { ...game.stock, basic: 1 } } }))
  expect(host.querySelector('.again-many')).toBeNull()
  click('.again-one')
  expect(again).toHaveBeenLastCalledWith(1)
  expect(host.querySelector('.actions')?.textContent).toContain('查看图鉴')
  expect(host.querySelector('.reveal-back')?.textContent).toContain('返回主页')
})

it('汇总所有包种库存，当前包种耗尽后可打开剩余库存或进入市场', () => {
  const game = newGame()
  game.stock.mix = 4
  update({ game, pack: 'mix' })
  render(false, false)
  click('.actions .cta')
  expect(host.querySelector('.batch-stock')?.textContent).toBe('合辑包剩余 4 包')
  expect(host.querySelector('.again-many span')?.textContent).toBe('共 14 包')
  click('.again-one')
  expect(again).toHaveBeenCalledWith(1)
  act(() => update({ game: { ...game, stock: { ...game.stock, mix: 0 } } }))
  expect(host.querySelector('.again-one')).toBeNull()
  expect(host.querySelector('.batch-stock')?.textContent).toContain('剩余 0 包')
  expect(host.querySelector('.again-many span')?.textContent).toBe('共 10 包')
  click('.again-many')
  expect(again).toHaveBeenLastCalledWith('all')
  act(() => update({ game: { ...game, stock: { ...game.stock, basic: 0, mix: 0 } } }))
  expect(host.querySelector('.again-many')).toBeNull()
  click('.to-supply')
  expect(supply).toHaveBeenCalledTimes(1)
  expect(again).toHaveBeenCalledTimes(2)
})

it('一键开完混合库存紧凑平铺全部卡片，超 60 张时分页展示，保留试听且不再开新奖励包', () => {
  const records = parseCatalog(data).slice(0, 61)
  const game = newGame()
  game.stock.basic = 0
  game.stock.gold = 2
  update({
    openedAll: true,
    quantity: 18,
    game,
    batch: [
      ...records.map((record) => ({ record, rarity: 'R' as const })),
      { melody: { id: 1, seed: 5, rarity: 'N', collectedAt: 1, favorite: false }, rarity: 'N' },
    ],
    receipt: { xp: 43, level: 5, levelUps: 4, trophies: [], achievements: [] },
  })
  const snapshot = useSession.getState()
  render(false, false)
  expect(host.querySelector('main')?.classList.contains('dense-cards')).toBe(true)
  expect(host.textContent).toContain('已打开 18 包')
  expect(host.textContent).toContain('共 62 张')
  expect(host.querySelector('.reveal-toast')?.textContent).toContain('61 张录音 · 1 张旋律')
  expect(host.querySelector('.reveal-toast')?.textContent).toContain('升至 Lv. 5 · 宝箱 +4')
  expect(host.querySelector('.back, .play-order, .again-many, .again-one')).toBeNull()
  expect(fronts()).toEqual(Array(60).fill(true))
  expect(host.querySelector('.record-pages button:first-child:disabled')).toBeTruthy()
  click('.record-pages button:last-child')
  expect(host.querySelector('.record-pages span')?.textContent).toBe('2 / 2')
  expect(fronts()).toEqual([true, true])
  click('.mel-play')
  expect(listen).toHaveBeenCalledWith(records[60])
  render(true, false)
  expect(host.querySelector('.record-pages button:enabled')).toBeNull()
  render(false, false)
  expect(host.querySelector('.earned')?.textContent).toContain('+43 XP')
  expect(host.querySelectorAll('.mel-play')).toHaveLength(2)
  click('.record-pages button:first-child')
  expect(fronts()).toHaveLength(60)
  expect(host.querySelector('.to-supply')?.textContent).toContain('前往市场')
  click('.to-supply')
  expect(supply).toHaveBeenCalledOnce()
  expect(again).not.toHaveBeenCalled()
  expect(useSession.getState()).toBe(snapshot)
})

it('一次开完 22 张直接紧凑平铺无需分页，卡片内嵌试听按钮且无卡片外底栏，底部停靠栏可直接返回主页', () => {
  const records = parseCatalog(data).slice(0, 22)
  update({
    openedAll: true,
    quantity: 8,
    batch: records.map((record) => ({ record, rarity: 'R' as const })),
  })
  render(false, false)
  expect(host.querySelector('main')?.classList.contains('dense-cards')).toBe(true)
  expect(fronts()).toEqual(Array(22).fill(true))
  expect(host.querySelector('.record-pages')).toBeNull()
  expect(host.querySelector('.card-receipt')).toBeNull()
  expect(host.querySelectorAll('.face .card-play')).toHaveLength(22)
  expect(host.querySelector('main')?.firstElementChild?.classList.contains('dealt')).toBe(true)
  expect(host.querySelector('main')?.lastElementChild?.classList.contains('reveal-bar')).toBe(true)
  act(() => host.querySelector<HTMLElement>('.face-clickable .music-card')!.click())
  expect(listen).toHaveBeenCalledWith(records[0])
  click('.reveal-back')
  expect(home).toHaveBeenCalledOnce()
  expect(again).not.toHaveBeenCalled()
})

it('点击瞬间若其他页面改变了库存，不能把未显示的包一起打开', () => {
  render(false, false)
  click('.actions .cta')
  const game = newGame()
  game.stock.gold = 1
  act(() => {
    update({ game })
    host.querySelector<HTMLButtonElement>('.again-many')!.click()
  })
  expect(again).not.toHaveBeenCalled()
  expect(host.querySelector('.again-many span')?.textContent).toBe('共 11 包')
  click('.again-many')
  expect(again).toHaveBeenCalledExactlyOnceWith('all')
})

it('收藏室和专题不显示库存操作', () => {
  render()
  click('.actions .cta')
  expect(host.querySelector('.batch-stock, .repeat-actions')).toBeNull()
  act(() => update({ pack: 'theme' }))
  render(false, false)
  expect(host.querySelector('.batch-stock, .repeat-actions')).toBeNull()
  click('.actions .cta')
  expect(home).toHaveBeenCalledTimes(1)
})

it('结算中或存在弹窗时禁止重复开包，连续点击也不能提交两次', () => {
  again.mockImplementation(() => update({ busy: true }))
  render(false, false)
  click('.actions .cta')
  render(true, false)
  click('.again-one')
  expect(again).not.toHaveBeenCalled()
  render(false, false)
  act(() => {
    host.querySelector<HTMLButtonElement>('.again-one')!.click()
    host.querySelector<HTMLButtonElement>('.again-many')!.click()
  })
  expect(again).toHaveBeenCalledTimes(1)
  expect(host.querySelector('.actions button:enabled')).toBeNull()
  act(() => update({ busy: false }))
  click('.again-one')
  expect(again).toHaveBeenCalledTimes(2)
})

it('右箭头跳过已翻卡，按住、组合键、弹窗和结果页都不会触发额外操作', () => {
  function right(opts: KeyboardEventInit = {}) {
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', ...opts }))
    })
  }
  render(false, false)
  click('[aria-label="翻开第 2 张卡"]')
  right()
  right({ repeat: true })
  right({ altKey: true })
  render(true, false)
  right()
  expect(fronts()).toEqual([true, true, false, false])
  render(false, false)
  right()
  right()
  right()
  expect(fronts()).toEqual([true, true, true, true])
  expect(again).not.toHaveBeenCalled()
})
