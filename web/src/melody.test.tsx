// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { Melodies } from './Melodies'
import { describeMelody, renderMelody } from './melody'
import type { Melody } from './game'

const cards: Melody[] = Array.from({ length: 21 }, (_, i) => ({
  id: i + 1,
  seed: 71 + i,
  rarity: i === 2 ? 'SSR' : 'N',
  favorite: i === 2,
  collectedAt: 123 + i,
}))

afterEach(() => vi.unstubAllGlobals())

it('同种子重放相同的旋律，收藏信息不影响旋律的音符和音色', () => {
  const original = cards[0]
  const changed = { ...original, favorite: true, collectedAt: 456 }
  expect(describeMelody(original)).toEqual(describeMelody(changed))
  const clip = renderMelody(original)
  const copy = renderMelody(changed)
  expect(copy.length).toEqual(clip.length)
  expect(clip.every((sample, i) => sample === copy[i])).toBe(true)
  expect(new Set(cards.map((card) => describeMelody(card).style)).size).toBe(4)
  const next = renderMelody(cards[1])
  expect(clip.some((sample, i) => sample !== next[i])).toBe(true)
})

it('试听片段时长为 5 至 10 秒，非静音，峰值有余量', () => {
  for (const card of cards.slice(0, 5)) {
    const samples = renderMelody(card)
    expect(samples.length / 22050).toBeGreaterThan(5)
    expect(samples.length / 22050).toBeLessThan(10)
    const peak = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0)
    expect(peak).toBeGreaterThan(0.05)
    expect(peak).toBeLessThan(0.6)
  }
})

it('只在主动点击时播放，换曲、换页与卸载时会停止，喜欢和等级可筛选', () => {
  const start = vi.fn()
  const stop = vi.fn()
  const disconnect = vi.fn()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running'
      createBuffer() {
        return { copyToChannel: vi.fn() }
      }
      createBufferSource() {
        return { connect: vi.fn(), disconnect, start, stop }
      }
    },
  )
  const host = document.createElement('div')
  const root = createRoot(host)
  const favorite = vi.fn()
  const click = (selector: string) => act(() => host.querySelector<HTMLButtonElement>(selector)!.click())
  try {
    act(() => root.render(<Melodies melodies={cards} onFavorite={favorite} />))
    expect(host.querySelectorAll('article')).toHaveLength(20)
    expect(start).not.toHaveBeenCalled()
    click('article:first-child .mel-play')
    click('article:nth-child(2) .mel-play')
    expect(start).toHaveBeenCalledTimes(2)
    expect(stop).toHaveBeenCalledTimes(1)
    expect(host.querySelectorAll('.mel-play[aria-pressed=true]')).toHaveLength(1)
    click('button[aria-label=下一页]')
    expect(stop).toHaveBeenCalledTimes(2)
    expect(host.querySelectorAll('article')).toHaveLength(1)
    click('.mel-love')
    expect(favorite).toHaveBeenCalledWith(21)
    click('.mel-tools>button')
    expect(host.querySelector('article')?.textContent).toContain('#00003')
    const select = host.querySelector('select')!
    act(() => {
      select.value = 'N'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(host.textContent).toContain('没有符合条件')
    click('.mel-empty button')
    click('.mel-play')
  } finally {
    act(() => root.unmount())
  }
  expect(stop).toHaveBeenCalledTimes(3)
  expect(disconnect).toHaveBeenCalledTimes(3)
})
