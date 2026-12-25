// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { newGame, shelfPacks, type StockPack } from './game'
import * as library from './library'
import { NotificationCenter } from './NotificationCenter'
import { clearNotifications, useNotifications } from './notifications'
import { PlayerBar, SupplyMarket, TrophyPage } from './PlayerPanel'
import { update, useSession } from './session'

const host = document.createElement('div')
const slot = 2
const start = slot * 900_000
let root: ReturnType<typeof createRoot>

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  vi.setSystemTime(start)
  clearNotifications()
  root = createRoot(host)
  update({ game: newGame(), pack: 'theme', busy: false, error: '' })
})
afterEach(() => {
  act(() => root.unmount())
  clearNotifications()
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const cells = () => Array.from(host.querySelectorAll<HTMLButtonElement>('.shelf button'))
const daily = () => host.querySelector<HTMLButtonElement>('.daily-pack button')!
const inventory = () => host.querySelector<HTMLButtonElement>('.market-stock')!

function mount(xp = 10) {
  const close = vi.fn()
  update({ game: { ...newGame(), xp } })
  act(() => root.render(<SupplyMarket close={close} />))
  return close
}

it('未达 2 级可领基础包，六格展示但锁定，倒计时结束不会自动领取', async () => {
  const grant = vi.spyOn(library, 'claimSupply').mockImplementation(async () => {
    const { game } = useSession.getState()
    update({ game: { ...game, supplyAt: Date.now() + 300_000, stock: { ...game.stock, basic: 15 } } })
  })
  const close = mount(4)
  expect(host.querySelector('main h1')?.textContent?.trim()).toBe('市场')
  expect(host.querySelector('.player-bar,dialog')).toBeNull()
  expect(host.textContent).toContain('2 级解锁，还需 6 XP')
  expect(cells()).toHaveLength(6)
  expect(cells().every((cell) => cell.disabled)).toBe(true)
  expect(daily().textContent).toBe('领取 5 包')
  await act(async () => daily().click())
  expect(daily().disabled).toBe(true)
  expect(daily().textContent).toContain('5:00')
  expect(inventory().textContent).toContain('我的卡包 · 15')
  expect(host.querySelector('.supply-receipt')).toBeNull()
  act(() => {
    vi.advanceTimersByTime(299_000)
  })
  expect(daily().textContent).toContain('0:01')
  act(() => {
    vi.advanceTimersByTime(1_000)
  })
  expect(daily().disabled).toBe(false)
  expect(grant).toHaveBeenCalledTimes(1)
  expect(close).not.toHaveBeenCalled()
  act(() => inventory().click())
  expect(close).toHaveBeenCalledOnce()
  expect(useSession.getState()).toMatchObject({ pack: 'basic', game: { opened: 0, stock: { basic: 15 } } })
})

it('一格写入中仍可点另一格，忽略连点，到账只更新库存和对应格，不追加跳转按钮', async () => {
  let finish!: (pack: StockPack) => void
  const first = new Promise<StockPack>((resolve) => {
    finish = resolve
  })
  const grant = vi.spyOn(library, 'claimShelf').mockImplementation(async (period, i) => {
    const pack = i === 0 ? await first : shelfPacks(period)[i]
    const { game } = useSession.getState()
    update({
      game: {
        ...game,
        shelfSlot: period,
        shelfTaken: [...game.shelfTaken, i],
        stock: { ...game.stock, [pack]: game.stock[pack] + 1 },
      },
    })
    return pack
  })
  const close = mount()
  const [one, two, , four] = cells()
  act(() => {
    one.click()
    one.click()
  })
  expect(one.disabled).toBe(true)
  expect(two.disabled).toBe(false)
  await act(async () => two.click())
  await act(async () => four.click())
  expect(grant.mock.calls).toEqual([
    [slot, 0],
    [slot, 1],
    [slot, 3],
  ])
  await act(async () => finish(shelfPacks(slot)[0]))
  expect(host.textContent).toContain('已领 3/6')
  expect(one.textContent).toContain('已领取')
  expect(two.disabled).toBe(true)
  expect(one.textContent?.match(/已领取/g)).toHaveLength(1)
  for (const i of [0, 1, 3]) {
    const pack = shelfPacks(slot)[i]
    expect(useSession.getState().game.stock[pack]).toBe(newGame().stock[pack] + 1)
  }
  expect(inventory().textContent).toContain('我的卡包 · 13')
  expect(host.textContent).not.toContain('前往')
  expect(close).not.toHaveBeenCalled()
  expect(useSession.getState().pack).toBe('theme')
  act(() => inventory().click())
  expect(close).toHaveBeenCalledOnce()
  expect(useSession.getState()).toMatchObject({ pack: 'basic', game: { opened: 0 } })
})

it('货架整轮切换，旧轮领取状态不沿用，失败可原地重试', async () => {
  const grant = vi
    .spyOn(library, 'claimShelf')
    .mockRejectedValueOnce(new Error('货架已更新，请重新选择。'))
    .mockResolvedValueOnce('mix')
  vi.setSystemTime(start + 899_000)
  mount()
  act(() => update({ game: { ...useSession.getState().game, shelfSlot: slot, shelfTaken: [0] } }))
  expect(cells()[0].disabled).toBe(true)
  expect(host.textContent).toContain('0:01 后刷新')
  act(() => {
    vi.advanceTimersByTime(1_000)
  })
  expect(host.textContent).toContain('15:00 后刷新')
  expect(cells().every((cell) => !cell.disabled)).toBe(true)
  await act(async () => cells()[0].click())
  expect(host.querySelector('[role=alert]')?.textContent).toContain('货架已更新')
  expect(inventory().textContent).toContain('我的卡包 · 10')
  await act(async () => cells()[0].click())
  expect(grant).toHaveBeenLastCalledWith(slot + 1, 0)
  expect(host.querySelector('[role=alert]')).toBeNull()
  // 只展示已同步的真实库存，写入回执不额外加一次。
  expect(inventory().textContent).toContain('我的卡包 · 10')
  const { game } = useSession.getState()
  act(() => update({ game: { ...game, stock: { ...game.stock, mix: 1 } } }))
  expect(inventory().textContent).toContain('我的卡包 · 11')
})

it('从录音专题返回我的卡包时选中基础包，退出后停止倒计时', () => {
  const close = mount()
  act(() => inventory().click())
  expect(close).toHaveBeenCalledOnce()
  expect(useSession.getState().pack).toBe('basic')
  act(() => root.render(null))
  expect(vi.getTimerCount()).toBe(0)
})

function mountBar(chests = 0, onPacksArrived?: (count: number) => void) {
  const original = { showModal: HTMLDialogElement.prototype.showModal, close: HTMLDialogElement.prototype.close }
  Object.assign(HTMLDialogElement.prototype, { showModal: vi.fn(), close: vi.fn() })
  update({ game: { ...newGame(), chests }, batch: [], homeFeedback: null, error: '' })
  act(() =>
    root.render(
      <>
        <PlayerBar onPacksArrived={onPacksArrived} />
        <NotificationCenter />
      </>,
    ),
  )
  return {
    chest: host.querySelector<HTMLButtonElement>('.claim-chests')!,
    dispose() {
      act(() => root.render(null))
      clearNotifications()
      Object.assign(HTMLDialogElement.prototype, original)
    },
  }
}

it('主页进度区只保留概率和宝箱入口，空宝箱不可领，查看概率不领取', () => {
  const claim = vi.spyOn(library, 'claimAllChests')
  const { chest, dispose } = mountBar()
  try {
    expect(host.querySelectorAll('.player-bar button')).toHaveLength(2)
    expect(chest.disabled).toBe(true)
    act(() => chest.click())
    act(() => host.querySelector<HTMLButtonElement>('.game-tools button')!.click())
    expect(host.querySelector('dialog h2')?.textContent).toBe('开包概率')
    expect(host.querySelector('dialog')?.textContent).toContain('升级宝箱')
    expect(claim).not.toHaveBeenCalled()
  } finally {
    dispose()
  }
})

it('点击宝箱不再弹出弹窗，改为直接领取并播放卡包飞向我的卡包的动画，保存中不重入且不改变选中专题', async () => {
  let resolve!: (packs: StockPack[]) => void
  const request = new Promise<StockPack[]>((done) => {
    resolve = done
  })
  const claim = vi.spyOn(library, 'claimAllChests').mockReturnValue(request)
  const arrived = vi.fn()
  const { chest, dispose } = mountBar(3, arrived)
  try {
    act(() => {
      chest.click()
      chest.click()
    })
    expect(claim).toHaveBeenCalledOnce()
    expect(host.querySelector('dialog')).toBeNull()
    expect(chest.disabled).toBe(true)
    await act(async () => {
      const { game } = useSession.getState()
      update({ game: { ...game, chests: 0, stock: { ...game.stock, mix: 2, rare: 1 } } })
      resolve(['mix', 'rare', 'mix'])
    })
    expect(host.querySelector('dialog')).toBeNull()
    expect(document.querySelectorAll('.chest-fly-layer .chest-fly-pack')).toHaveLength(3)
    expect(useSession.getState().pack).toBe('theme')

    act(() => {
      vi.advanceTimersByTime(700)
    })
    expect(arrived).toHaveBeenCalledWith(3, 'rare')
    expect(document.querySelector('.notification-hub')?.textContent).toContain('开启 3 个升级宝箱')

    act(() => {
      vi.advanceTimersByTime(2600)
    })
    expect(document.querySelector('.chest-fly-layer')).toBeNull()
    expect(chest.disabled).toBe(true)
    expect(useNotifications.getState().items).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    dispose()
  }
})

it('领取失败不弹窗而是上报错误并支持原地重试', async () => {
  const claim = vi
    .spyOn(library, 'claimAllChests')
    .mockRejectedValueOnce(new Error('保存失败'))
    .mockResolvedValueOnce(['basic'])
  const arrived = vi.fn()
  const { chest, dispose } = mountBar(1, arrived)
  try {
    await act(async () => chest.click())
    expect(host.querySelector('dialog')).toBeNull()
    expect(useSession.getState().error).toBe('保存失败')
    expect(document.querySelector('.notification-hub [role="alert"]')?.textContent).toContain('保存失败')
    await act(async () => chest.click())
    expect(claim).toHaveBeenCalledTimes(2)
    act(() => {
      vi.advanceTimersByTime(3300)
    })
    expect(arrived).toHaveBeenCalledWith(1, 'basic')
    expect(useSession.getState().pack).toBe('theme')
    expect(useNotifications.getState().items).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    dispose()
  }
})

it('返回主页后通过顶部浮层播报经验增量、升级宝箱与新成就，且进度面板保持简洁无内联横幅', () => {
  const { dispose } = mountBar(3)
  try {
    act(() =>
      update({
        homeFeedback: {
          id: 1,
          xp: 34,
          beforeLevel: 31,
          level: 34,
          levelUps: 3,
          trophies: ['warmup'],
          achievements: ['初次入藏'],
        },
      }),
    )
    expect(useSession.getState().homeFeedback).toBeNull()
    // 进度面板不再堆叠占用空间的内联 XP / 里程碑横幅
    expect(host.querySelector('.xp-gain-pop')).toBeNull()
    expect(host.querySelector('.home-milestone')).toBeNull()
    expect(host.querySelector('.level-card')?.classList.contains('is-gaining')).toBe(true)

    // 统一路由至顶部悬浮通知中心
    const hubText = document.querySelector('.notification-hub')?.textContent ?? ''
    expect(hubText).toContain('+34 XP')
    expect(hubText).toContain('升至 Lv. 34 · 宝箱 +3')
    expect(hubText).not.toContain('唱针落下')
    expect(hubText).toContain('初次入藏')

    act(() => {
      vi.advanceTimersByTime(4300)
    })
    expect(useNotifications.getState().items).toHaveLength(0)
    expect(document.querySelectorAll('.notification-pill')).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    dispose()
  }
})

it('奖杯是独立页面，显示达成数量和各档累计张数', () => {
  const game = newGame()
  game.trophies = ['warmup']
  game.counts.N = 3
  update({ game })
  act(() => root.render(<TrophyPage />))
  expect(host.querySelector('main h1')?.textContent?.trim()).toBe('奖杯')
  expect(host.querySelector('progress')?.value).toBe(1)
  expect(host.querySelector('.trophy-list .won')?.textContent).toContain('唱针落下')
  expect(host.querySelector('.rank-counts')?.textContent).toContain('3 张')
  expect(host.querySelector('.player-bar,dialog')).toBeNull()
})
