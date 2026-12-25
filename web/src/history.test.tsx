// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { newGame, rarities, type Melody } from './game'
import { History } from './History'
import type { Recording } from './library'
import { describeMelody } from './melody'
import type { OpenLog } from './profile'
import { RevealFx } from './RevealFx'
import { update, useSession } from './session'

const live: Recording = {
  recordingId: 'live',
  songId: 'song',
  title: '晴天',
  artist: '周杰伦',
  year: 2004,
  album: '演唱会',
  track: 1,
  version: '现场版',
  themes: ['mandarin'],
}
const melody: Melody = { id: 24, seed: 78, collectedAt: 100, favorite: false, rarity: 'N' }
const log: OpenLog = {
  id: 'batch',
  openedAt: 100,
  label: '基础包',
  quantity: 2,
  xp: 6,
  cards: [
    { seed: melody.seed, rarity: 'N' },
    { recordingId: live.recordingId, rarity: 'SR' },
  ],
}

let host: HTMLDivElement
let root: Root
const click = (selector: string) => act(() => host.querySelector<HTMLButtonElement>(selector)!.click())
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  root = createRoot(host)
  update(useSession.getInitialState())
})
afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
})

it('老存档只显示成长统计，空记录不推算历史明细，空存档占比为零', () => {
  const game = newGame()
  game.opened = 10
  game.counts.N = 8
  game.counts.SSR = 4
  update({ game })
  act(() => root.render(<History show={vi.fn()} />))
  expect(host.textContent).toContain('还没有开包记录')
  expect(host.querySelector('article')).toBeNull()
  expect(host.querySelector('.history-totals')?.textContent).toContain('累计开包 10 包')
  expect(host.querySelector('.history-totals')?.textContent).toContain('获得卡片 12 张')
  expect(host.textContent).toContain('33.3%')
  act(() => update({ game: newGame() }))
  expect(Array.from(host.querySelectorAll('.history-stats li small'), (el) => el.textContent)).toEqual(
    Array(9).fill('0%'),
  )
})

it('按种子找到重新编号后的旋律，打开指定版本录音详情时停止试听', () => {
  const start = vi.fn()
  const stop = vi.fn()
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running'
      createBuffer() {
        return { copyToChannel: vi.fn() }
      }
      createBufferSource() {
        return { connect: vi.fn(), disconnect: vi.fn(), start, stop }
      }
    },
  )
  const show = vi.fn()
  update({
    history: [log],
    catalog: [{ ...live, recordingId: 'studio', version: '录音室版' }, live],
    melodies: [melody],
  })
  act(() => root.render(<History show={show} />))
  expect(host.textContent).toContain('基础包 × 2')
  expect(host.textContent).toContain('+6 XP')
  expect(host.textContent).toContain(describeMelody(melody).title)
  expect(host.textContent).toContain('#00024')
  expect(start).not.toHaveBeenCalled()
  click('.mel-play')
  expect(start).toHaveBeenCalledOnce()
  click('.history-track')
  expect(stop).toHaveBeenCalledOnce()
  expect(show).toHaveBeenCalledWith(live)
})

it('按批次翻页和筛选，显示整批结果，下架的卡片没有误导性入口', () => {
  const other = Array.from({ length: 8 }, (_, i): OpenLog => ({
    ...log,
    id: String(i),
    openedAt: 1000 - i,
    quantity: 1,
    cards: [{ seed: i, rarity: 'N' }],
  }))
  update({ history: [...other, log] })
  act(() => root.render(<History show={vi.fn()} />))
  expect(host.querySelectorAll('article')).toHaveLength(8)
  click('.record-pages button:last-child')
  expect(host.querySelectorAll('article')).toHaveLength(1)
  const select = host.querySelector('select')!
  function filter(grade: string) {
    act(() => {
      select.value = grade
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
  }
  filter('N')
  expect(host.querySelectorAll('article')).toHaveLength(8)
  filter('SR')
  expect(host.querySelectorAll('article li')).toHaveLength(2)
  expect(host.textContent).toContain('录音已下架')
  expect(host.textContent).toContain('未找到旋律')
  expect(host.querySelector('article button')).toBeNull()
  filter('UR')
  expect(host.textContent).toContain('最近没有包含 UR 的批次')
  click('.mel-empty button')
  expect(host.querySelectorAll('article')).toHaveLength(8)
})

it('只有 SR 及以上在翻面时附加轻量标记，移除旧版 SVG 路径并由 Canvas 预设逐档递增粒子量', () => {
  let prevBurst = 0
  for (const [index, rarity] of rarities.entries()) {
    act(() => root.render(<RevealFx rarity={rarity} />))
    if (index < 3) {
      expect(host.children).toHaveLength(0)
      continue
    }
    expect(host.firstElementChild?.getAttribute('aria-hidden')).toBe('true')
    expect(host.firstElementChild?.getAttribute('data-grade')).toBe(rarity)
    expect(host.querySelectorAll('svg')).toHaveLength(0)
    const burstCount = Number(host.firstElementChild?.getAttribute('data-burst-count'))
    expect(burstCount).toBeGreaterThan(prevBurst)
    prevBurst = burstCount
  }
})

it('窄屏统计按需展开，保留累计数字与原始明细', () => {
  update({ history: [log] })
  act(() => root.render(<History show={vi.fn()} />))
  const toggle = host.querySelector<HTMLButtonElement>('.history-stats-toggle')!
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(toggle.getAttribute('aria-controls')).toBe(host.querySelector('.history-stats ul')?.id)
  const batch = host.querySelector('article')
  expect(batch).not.toBeNull()
  click('.history-stats-toggle')
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  click('.history-stats-toggle')
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(host.querySelector('article')).toBe(batch)
  expect(host.querySelector('.history-totals')).not.toBeNull()
})

it('按稀有度自动展开后允许手动收起，不影响其他筛选中的展开状态', () => {
  const cards = Array.from({ length: 12 }, (_, i) => ({ seed: i, rarity: i === 11 ? 'UR' as const : 'N' as const }))
  update({ history: [{ ...log, cards }] })
  act(() => root.render(<History show={vi.fn()} />))
  const select = host.querySelector('select')!
  function filter(grade: string) {
    act(() => {
      select.value = grade
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
  }
  click('.history-expand-btn')
  filter('UR')
  expect(host.querySelectorAll('article li')).toHaveLength(12)
  click('.history-expand-btn')
  expect(host.querySelectorAll('article li')).toHaveLength(8)
  filter('')
  expect(host.querySelectorAll('article li')).toHaveLength(12)
  filter('UR')
  expect(host.querySelectorAll('article li')).toHaveLength(8)
  click('.history-expand-btn')
  expect(host.querySelectorAll('article li')).toHaveLength(12)
})
