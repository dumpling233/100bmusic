// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NotificationCenter } from './NotificationCenter'
import {
  clearNotifications,
  DEFAULT_NOTIFICATION_DURATIONS,
  dismissNotification,
  dismissNotificationByKey,
  MAX_VISIBLE_NOTIFICATIONS,
  notify,
  pauseNotification,
  resumeNotification,
  useNotifications,
  type NotificationKind,
} from './notifications'
import * as library from './library'
import { announceHomeFeedback, update, useSession, wish } from './session'

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  clearNotifications()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<NotificationCenter />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  clearNotifications()
  update(useSession.getInitialState())
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const hub = () => document.querySelector<HTMLElement>('.notification-hub')!
const pills = () => Array.from(document.querySelectorAll<HTMLElement>('.notification-pill'))

it('支持全部 8 种语义通知类型、图标、detail/badge 及无障碍属性，error 保留 toast 与 role=alert', () => {
  const allKinds: NotificationKind[] = ['xp', 'level', 'trophy', 'medal', 'pack', 'success', 'info', 'error']

  for (const kind of allKinds) {
    act(() => {
      clearNotifications()
      notify({
        kind,
        title: `标题-${kind}`,
        detail: `详情-${kind}`,
        badge: kind === 'xp' ? '+12 XP' : undefined,
      })
    })
    const list = pills()
    expect(list).toHaveLength(1)
    const pill = list[0]
    expect(pill.getAttribute('data-kind')).toBe(kind)
    expect(pill.querySelector('.notification-icon svg')).toBeTruthy()
    expect(pill.querySelector('.notification-title')?.textContent).toBe(`标题-${kind}`)
    expect(pill.querySelector('.notification-detail')?.textContent).toBe(`详情-${kind}`)
    if (kind === 'xp') {
      expect(pill.querySelector('.notification-badge')?.textContent).toBe('+12 XP')
    }
    if (kind === 'error') {
      expect(pill.getAttribute('role')).toBe('alert')
      expect(pill.getAttribute('aria-live')).toBe('assertive')
      expect(pill.classList.contains('toast')).toBe(true)
    } else {
      expect(pill.getAttribute('role')).toBe('status')
      expect(pill.getAttribute('aria-live')).toBe('polite')
      expect(pill.classList.contains('toast')).toBe(false)
    }
  }
  expect(hub().parentElement).toBe(document.body)
})

it('遵循分级自动消失时长并播放平滑退场，结束后零残留定时器', () => {
  act(() => {
    notify({ kind: 'xp', title: '+10 XP' })
    notify({ kind: 'trophy', title: '获得奖杯 · 唱针落下', detail: '+3 XP' })
    notify({ kind: 'error', title: '保存失败' })
  })
  expect(pills()).toHaveLength(3)

  // xp 默认 3200ms：3000ms 进入退出态，3200ms 彻底移除
  act(() => vi.advanceTimersByTime(DEFAULT_NOTIFICATION_DURATIONS.xp - 200))
  expect(pills().find((p) => p.dataset.kind === 'xp')?.classList.contains('is-exiting')).toBe(true)
  act(() => vi.advanceTimersByTime(200))
  expect(pills().map((p) => p.dataset.kind)).toEqual(['error', 'trophy'])

  // trophy 默认 4200ms
  act(() => vi.advanceTimersByTime(DEFAULT_NOTIFICATION_DURATIONS.trophy - DEFAULT_NOTIFICATION_DURATIONS.xp))
  expect(pills().map((p) => p.dataset.kind)).toEqual(['error'])

  // error 默认 5500ms
  act(() => vi.advanceTimersByTime(DEFAULT_NOTIFICATION_DURATIONS.error - DEFAULT_NOTIFICATION_DURATIONS.trophy))
  expect(pills()).toHaveLength(0)
  expect(vi.getTimerCount()).toBe(0)
})

it('智能限制最多 3 条可见堆叠，优先淘汰最早的非错误通知并清理定时器', () => {
  const dismissed: string[] = []
  act(() => {
    notify({ kind: 'error', title: '重要错误', onDismiss: () => dismissed.push('err') })
    notify({ kind: 'info', title: '信息一', onDismiss: () => dismissed.push('i1') })
    notify({ kind: 'pack', title: '卡包二', onDismiss: () => dismissed.push('p2') })
    notify({ kind: 'success', title: '成功三', onDismiss: () => dismissed.push('s3') })
  })

  expect(pills()).toHaveLength(MAX_VISIBLE_NOTIFICATIONS)
  expect(pills().map((p) => p.querySelector('.notification-title')?.textContent)).toEqual([
    '成功三',
    '卡包二',
    '重要错误',
  ])
  expect(dismissed).toEqual(['i1'])

  act(() => clearNotifications())
  expect(pills()).toHaveLength(0)
  expect(vi.getTimerCount()).toBe(0)
})

it('支持快速连发去重合并与按 dedupeKey 原地更新，error 不叠×N 计数', () => {
  let id1 = ''
  let id2 = ''
  act(() => {
    id1 = notify({ kind: 'pack', title: '领取基础包 ×5' })
    id2 = notify({ kind: 'pack', title: '领取基础包 ×5' })
  })
  expect(id1).toBe(id2)
  expect(pills()).toHaveLength(1)
  expect(pills()[0].querySelector('.notification-count')?.textContent).toBe('×2')

  // dedupeKey 原地替换不同内容
  act(() => {
    notify({ kind: 'info', title: '已加入心愿单', dedupeKey: 'wish' })
    notify({ kind: 'info', title: '已移出心愿单', dedupeKey: 'wish' })
  })
  expect(pills()).toHaveLength(2)
  expect(pills()[0].querySelector('.notification-title')?.textContent).toBe('已移出心愿单')
  expect(pills()[0].querySelector('.notification-count')).toBeNull()

  // 相同 error 刷新计时但不显示 ×2
  act(() => {
    notify({ kind: 'error', title: '网络异常' })
    notify({ kind: 'error', title: '网络异常' })
  })
  const errPill = pills().find((p) => p.dataset.kind === 'error')!
  expect(errPill.querySelector('.notification-count')).toBeNull()
})

it('支持点击整条、关闭按钮、ID/Key 与 action 手动关闭并触发回调', () => {
  const onDismiss = vi.fn()
  const onAction = vi.fn()
  let id = ''
  act(() => {
    id = notify({
      kind: 'success',
      title: '已保存到歌单',
      action: { label: '查看歌单', onClick: onAction },
      onDismiss,
    })
  })
  expect(id).toMatch(/^ntf-/)
  act(() => pills()[0].querySelector<HTMLButtonElement>('.notification-action')!.click())
  expect(onAction).toHaveBeenCalledOnce()
  expect(onDismiss).toHaveBeenCalledOnce()
  expect(pills()).toHaveLength(0)

  act(() => {
    notify({ kind: 'info', title: '点关闭', dedupeKey: 'k1' })
    notify({ kind: 'info', title: '点整条', dedupeKey: 'k2' })
    notify({ kind: 'info', title: '按 Key 关', dedupeKey: 'k3' })
  })
  act(() => pills()[2].querySelector<HTMLButtonElement>('.notification-close')!.click())
  expect(pills()).toHaveLength(2)
  act(() => pills()[1].click())
  expect(pills()).toHaveLength(1)
  act(() => dismissNotificationByKey('k3'))
  expect(pills()).toHaveLength(0)

  // dismissNotification 对不存在的 ID 静默安全
  act(() => dismissNotification('non-existent'))
  expect(vi.getTimerCount()).toBe(0)
})

it('悬停暂停自动消失计时，移开后按剩余时间继续并正常关闭', () => {
  let id = ''
  act(() => {
    id = notify({ kind: 'info', title: '悬停测试', duration: 2000 })
  })
  act(() => vi.advanceTimersByTime(1000))
  act(() => {
    pauseNotification(id)
  })
  act(() => vi.advanceTimersByTime(5000))
  expect(useNotifications.getState().items).toHaveLength(1)

  act(() => {
    resumeNotification(id)
  })
  act(() => vi.advanceTimersByTime(999))
  expect(useNotifications.getState().items).toHaveLength(1)
  act(() => vi.advanceTimersByTime(1))
  expect(useNotifications.getState().items).toHaveLength(0)
  expect(vi.getTimerCount()).toBe(0)
})

it('减少动态效果模式下直接按时长移除且无空白通知入栈', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  expect(notify({ kind: 'info', title: '   ' })).toBe('')
  expect(pills()).toHaveLength(0)

  act(() => {
    notify({ kind: 'info', title: '静态提示', duration: 1000 })
  })
  act(() => vi.advanceTimersByTime(900))
  expect(pills()[0].classList.contains('is-exiting')).toBe(false)
  act(() => vi.advanceTimersByTime(100))
  expect(pills()).toHaveLength(0)
  expect(vi.getTimerCount()).toBe(0)
})

it('session.error 自动联动顶部 alert/toast，点击关闭回清 session.error，loadingError 不弹浮层', () => {
  act(() => update({ error: '这个卡包已集齐，来看看其他主题吧。', loadingError: false }))
  const alert = document.querySelector<HTMLElement>('.notification-hub .toast[role="alert"]')!
  expect(alert).toBeTruthy()
  expect(alert.textContent).toContain('这个卡包已集齐')

  act(() => alert.click())
  expect(useSession.getState().error).toBe('')
  expect(pills()).toHaveLength(0)

  act(() => update({ loadingError: true, error: '曲库加载失败，请刷新后重试。' }))
  expect(pills()).toHaveLength(0)
})

it('session homeFeedback 与 wish 自动路由到顶部通知中心且幂等去重', async () => {
  const feedback = {
    id: 7,
    xp: 18,
    beforeLevel: 2,
    level: 2,
    levelUps: 0,
    trophies: ['warmup'],
    achievements: ['初次入藏', '多面之声'],
  }
  act(() => {
    announceHomeFeedback(feedback)
    announceHomeFeedback(feedback)
  })
  expect(pills()).toHaveLength(2)
  expect(hub().textContent).toContain('+18 XP')
  expect(hub().textContent).toContain('点亮 2 枚成就')
  expect(hub().textContent).not.toContain('唱针落下')

  const rec: library.Recording = {
    recordingId: 'r-wish',
    songId: 's-wish',
    title: '晴天',
    artist: '周杰伦',
    album: '叶惠美',
    version: '录音室版',
    year: 2003,
    track: 3,
    themes: ['mandarin'],
  }
  vi.spyOn(library, 'toggleWish').mockResolvedValue(undefined)
  act(() => update({ catalog: [rec], wishes: [] }))
  await act(async () => {
    await wish('r-wish')
  })
  expect(hub().textContent).toContain('已加入心愿单')
  expect(hub().textContent).toContain('《晴天》')

  act(() => update({ wishes: [{ recordingId: 'r-wish', addedAt: 1 }] }))
  await act(async () => {
    await wish('r-wish')
  })
  expect(hub().textContent).toContain('已移出心愿单')
  expect(hub().textContent).not.toContain('已加入心愿单')
})

it('支持 popover=manual 顶层提升，确保在 modal dialog 打开时仍浮于最顶层', () => {
  const el = hub() as HTMLElement & {
    showPopover?: () => void
    hidePopover?: () => void
  }
  let open = false
  const showPopover = vi.fn(() => {
    open = true
  })
  const hidePopover = vi.fn(() => {
    open = false
  })
  const origMatches = el.matches.bind(el)
  el.showPopover = showPopover
  el.hidePopover = hidePopover
  vi.spyOn(el, 'matches').mockImplementation((sel) =>
    sel === ':popover-open' ? open : origMatches(sel),
  )

  const dlg = document.createElement('dialog')
  dlg.setAttribute('open', '')
  document.body.append(dlg)
  try {
    act(() => {
      notify({ kind: 'trophy', title: '获得奖杯 · 唱针落下', detail: '+3 XP' })
    })
    expect(el.getAttribute('popover')).toBe('manual')
    expect(showPopover).toHaveBeenCalledTimes(1)

    act(() => {
      notify({ kind: 'xp', title: '+10 XP' })
    })
    // dialog[open] 存在时重新提升至 top-layer 顶端
    expect(hidePopover).toHaveBeenCalledTimes(1)
    expect(showPopover).toHaveBeenCalledTimes(2)

    act(() => clearNotifications())
    expect(hidePopover).toHaveBeenCalledTimes(2)
    expect(el.hasAttribute('popover')).toBe(false)
  } finally {
    dlg.remove()
  }
})
