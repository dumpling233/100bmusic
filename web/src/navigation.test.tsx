// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { GalleryNav, GameNav, type Page } from './Navigation'

it('底栏四个独立入口，图鉴顶栏扁平五栏直达歌曲/歌手/专辑/分类/我的，忙碌时锁定切换', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const go = vi.fn()
  function show(page: Page, busy = false) {
    const props = { page, busy, go, reward: true }
    act(() => root.render(<><GameNav {...props} /><GalleryNav {...props} /></>))
  }
  const buttons = (nav: string) => Array.from(host.querySelectorAll<HTMLButtonElement>(nav + ' button'))
  try {
    show('packs')
    expect(buttons('.game-nav').map(b => b.textContent)).toEqual(['主页', '图鉴', '奖杯', '市场'])
    expect(buttons('.gallery-nav')).toHaveLength(0)
    buttons('.game-nav').forEach(b => b.click())
    expect(go.mock.calls.flat()).toEqual(['packs', 'collection', 'trophies', 'supply'])

    show('supply')
    expect(host.querySelector('[aria-current]')?.textContent).toBe('市场')

    for (const [page, label] of [
      ['collection', '歌曲'],
      ['artists', '歌手'],
      ['albums', '专辑'],
      ['topics', '分类'],
      ['room', '我的'],
    ] as const) {
      show(page)
      expect(buttons('.gallery-nav').map(b => b.textContent)).toEqual(['歌曲', '歌手', '专辑', '分类', '我的'])
      expect(host.querySelector('.game-nav [aria-current]')?.textContent).toBe('图鉴')
      expect(host.querySelector('.gallery-nav [aria-current]')?.textContent).toBe(label)
    }

    go.mockClear()
    buttons('.gallery-nav').forEach(b => b.click())
    expect(go.mock.calls.flat()).toEqual(['collection', 'artists', 'albums', 'topics', 'room'])

    expect(host.querySelector('.gallery-nav .reward-dot')).toBeTruthy()
    show('albums', true)
    expect(buttons('nav').every(b => b.disabled)).toBe(true)
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
