// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { newGame } from './game'
import * as library from './library'
import { PackExchange } from './PackExchange'
import { recordArrivedPacks, update, useSession } from './session'

const host = document.createElement('div')
let root: ReturnType<typeof createRoot>

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  root = createRoot(host)
  update({ game: newGame(), sound: false, arrivedPacks: null })
})

afterEach(() => {
  act(() => root.unmount())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function mount(game = newGame()) {
  const select = vi.fn()
  update({ game })
  act(() => root.render(<PackExchange onSelectPack={select} />))
  return select
}

const target = (name: string) =>
  host.querySelector<HTMLButtonElement>(`button[aria-label^="全部换成${name}"]`)!
const button = (label: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!

it('在目标卡上点一次就置换，保留同类包，回主页只播报实际换入量', async () => {
  const game = newGame()
  game.stock.jpop = 2
  game.tickets = 1
  recordArrivedPacks('basic', 5)
  const convert = vi.spyOn(library, 'convertAllPacksTo').mockResolvedValue({
    recycledPacks: 10, gainedTickets: 10, received: 2, spentTickets: 8, remainingTickets: 3,
  })
  const select = mount(game)
  const jpop = target('日音专场包')
  expect(jpop.textContent).toContain('+2 包')
  expect(jpop.textContent).toContain('回收 10 包')
  expect(jpop.textContent).toContain('余 3 券')
  await act(async () => jpop.click())
  expect(convert).toHaveBeenCalledExactlyOnceWith('jpop', game)
  expect(useSession.getState().arrivedPacks).toMatchObject({ packs: ['jpop'], count: 2 })
  expect(host.querySelector('[role=status]')?.textContent).toContain('日音专场包 ×2')
  expect(select).not.toHaveBeenCalled()
  act(() => button('前往日音专场包').click())
  expect(select).toHaveBeenCalledWith('jpop')
})

it('余额不足显示缺口且不提交，只有券可用时仍允许换入同类包', () => {
  const convert = vi.spyOn(library, 'convertAllPacksTo')
  const game = newGame()
  mount(game)
  const basic = target('基础包')
  expect(basic.textContent).toContain('还差 2 券')
  expect(basic.disabled).toBe(true)
  act(() => basic.click())
  expect(convert).not.toHaveBeenCalled()
  act(() => update({ game: { ...game, tickets: 5 } }))
  expect(basic.disabled).toBe(false)
  expect(basic.textContent).toContain('用券全换 +2 包')
  expect(basic.textContent).toContain('余 1 券')
})

it('连点和切换目标只提交一次，失败不播报到账并允许原地重试', async () => {
  let reject!: (error: Error) => void
  const pending = new Promise<never>((_, fail) => { reject = fail })
  const convert = vi.spyOn(library, 'convertAllPacksTo').mockReturnValue(pending)
  recordArrivedPacks('basic', 5)
  mount()
  const jpop = target('日音专场包')
  const mix = target('合辑包')
  act(() => {
    jpop.click()
    jpop.click()
    mix.click()
  })
  expect(convert).toHaveBeenCalledOnce()
  expect(jpop.disabled).toBe(true)
  expect(mix.disabled).toBe(true)
  expect(button('仅用券').disabled).toBe(true)
  await act(async () => reject(new Error('库存或券数已变化，请核对数量后重试。')))
  expect(host.querySelector('[role=alert]')?.textContent).toContain('已变化')
  expect(host.querySelector('[role=status]')).toBeNull()
  expect(useSession.getState().arrivedPacks).toMatchObject({ packs: ['basic'], count: 5 })
  expect(jpop.disabled).toBe(false)
  convert.mockResolvedValueOnce({
    recycledPacks: 10, gainedTickets: 10, received: 2, spentTickets: 8, remainingTickets: 2,
  })
  await act(async () => jpop.click())
  expect(convert).toHaveBeenCalledTimes(2)
  expect(host.querySelector('[role=alert]')).toBeNull()
})

it('仅用券和回收换券独立操作，不触发全部置换', async () => {
  const convert = vi.spyOn(library, 'convertAllPacksTo')
  const buy = vi.spyOn(library, 'exchangePacks').mockResolvedValue({ spentTickets: 28, received: 7 })
  const recycle = vi.spyOn(library, 'recyclePacks').mockResolvedValue({ recycled: 10, gainedTickets: 10 })
  mount({ ...newGame(), tickets: 29 })
  act(() => button('仅用券').click())
  expect(host.querySelector('.convert-all-btn')).toBeNull()
  const jpop = [...host.querySelectorAll('.exchange-item')].find((el) => el.textContent?.includes('日音专场包'))!
  expect([...jpop.querySelectorAll('button')].map((b) => b.textContent?.trim())).toEqual([
    '兑换 1 包', '换 5 包', '换 7 包',
  ])
  await act(async () => jpop.querySelector<HTMLButtonElement>('.exchange-max')!.click())
  expect(buy).toHaveBeenCalledExactlyOnceWith('jpop', 7)
  act(() => button('回收换券').click())
  expect(host.querySelector('.exchange-grid')).toBeNull()
  await act(async () => host.querySelector<HTMLButtonElement>('.recycle-all')!.click())
  expect(recycle).toHaveBeenCalledExactlyOnceWith({ basic: 10 })
  expect(convert).not.toHaveBeenCalled()
})
